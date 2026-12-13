import { isDemo, siteUrl, supabase } from "./supabase";
import { demoSalesData, demoUsers } from "./demo";
import { getDemoActor } from "./demoSession";
import { accessCacheStamp, canManageUsers } from "./domain";
import { idbClear, idbDeletePrefix, idbGet, idbSet } from "./idbcache";
import { defaultSalesQuery, salesQueryIsBounded, type SalesQuery } from "./salesRange";
import { AdminUser, Group, SalesData, Settings, Stage } from "./types";

export type { SalesQuery };

let demoCache: SalesData | null = null;
const demo = () => (demoCache ??= demoSalesData());
const sb = () => {
  if (!supabase) throw new Error("Supabase არ არის დაკავშირებული");
  return supabase;
};

/** ცხრილის სრული წაკითხვა: ჯერ რაოდენობა, შემდეგ 1000-იანი გვერდები (მაქს. 4 ერთდროულად). */
async function fetchAll<T>(table: string, select: string, build?: (q: any) => any): Promise<T[]> {
  const page = 1000;
  const head = sb().from(table).select("*", { count: "exact", head: true });
  const { count, error: e0 } = await (build ? build(head) : head);
  if (e0) throw new Error(`${table}: ${e0.message}`);
  const pages = Math.max(1, Math.ceil((count ?? 0) / page));
  const out: T[][] = new Array(pages);
  let next = 0;
  async function worker() {
    while (next < pages) {
      const i = next++;
      let q = sb().from(table).select(select).range(i * page, i * page + page - 1);
      if (build) q = build(q);
      const { data, error } = await q;
      if (error) throw new Error(`${table}: ${error.message}`);
      out[i] = (data ?? []) as T[];
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, pages) }, worker));
  return out.flat();
}

const DEALS_PAGE = 1000;
/** 100 გვერდი × 1000. ცოცხალი ბაზა ~23000 გარიგებაა; ზღვარი უსასრულო ციკლს კეტავს. */
const DEALS_SAFE_PAGE_CAP = 100;
const CHILD_ID_CHUNK = 200;

/** deals_safe ხედვას security_barrier აქვს და ORDER BY/LIMIT ინდექსამდე არ ჩადის.
 *  გვერდები keyset RPC-ით მიდის, თითო მოთხოვნა წინას ელოდება. */
async function fetchDealsSafe(query: SalesQuery): Promise<any[]> {
  const out: any[] = [];
  let after: number | null = null;
  for (let page = 0; page < DEALS_SAFE_PAGE_CAP; page++) {
    const { data, error } = await sb().rpc("deals_safe_page", {
      p_after_id: after,
      p_limit: DEALS_PAGE,
      p_from: query.from,
      p_to: query.to,
      p_include_active_booked: query.includeActiveBooked,
    });
    if (error) throw new Error(`deals_safe: ${error.message}`);
    const rows = (Array.isArray(data) ? data : []) as any[];
    out.push(...rows);
    if (rows.length < DEALS_PAGE) return out;
    const nextId = Number(rows[rows.length - 1]?.id);
    if (!Number.isFinite(nextId) || (after !== null && nextId <= after)) {
      throw new Error("deals_safe: გვერდის გასაღები არ წაიწია");
    }
    after = nextId;
  }
  throw new Error("deals_safe: გვერდების ლიმიტი ამოიწურა");
}

/** dealIds === null — მთელი ცხრილი (მთელი პერიოდი). მასივი — მხოლოდ ჩატვირთული გარიგებების შვილები. */
async function fetchForDeals<T extends Record<string, unknown>>(
  table: string,
  select: string,
  orderCol: string,
  dealIds: number[] | null,
): Promise<T[]> {
  if (dealIds == null) return fetchAll<T>(table, select, (q) => q.order(orderCol));
  if (!dealIds.length) return [];
  const parts: T[] = [];
  for (let i = 0; i < dealIds.length; i += CHILD_ID_CHUNK) {
    const ids = dealIds.slice(i, i + CHILD_ID_CHUNK);
    parts.push(...await fetchAll<T>(table, select, (q) => q.in("deal_id", ids).order(orderCol)));
  }
  parts.sort((a, b) => Number(a[orderCol] ?? 0) - Number(b[orderCol] ?? 0));
  return parts;
}

/** მონაცემების „ვერსია“: ბოლო სინქრონიზაციის კვალი (გარიგებები, ისტორია, ტასკები). */
function syncedAtFromStamp(stamp: string | null): string | null {
  if (!stamp || stamp.startsWith("x|")) return null;
  const head = stamp.split("|")[0];
  return head || null;
}

async function dataStamp(): Promise<string | null> {
  try {
    const one = async (table: string, col: string) => {
      const { data, error } = await sb().from(table).select(col).order(col, { ascending: false, nullsFirst: false }).limit(1);
      if (error) return "x";
      return String((data?.[0] as any)?.[col] ?? "");
    };
    const dealsStamp = async () => {
      const { data, error } = await sb().rpc("deals_safe_stamp");
      if (error) return "x";
      return data == null ? "" : String(data);
    };
    const [d, h, t] = await Promise.all([dealsStamp(), one("deal_stage_history", "id"), one("deal_tasks", "synced_at")]);
    return `${d}|${h}|${t}`;
  } catch { return null; }
}

async function loadSettings(): Promise<Settings> {
  const { data, error } = await sb().from("app_settings").select("key,value");
  if (error) throw error;
  const s: any = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
  return {
    work_schedule: s.work_schedule ?? { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 },
    cycle_start_group: s.cycle_start_group ?? "active",
    sync: s.sync ?? { categories: [0, 3, 4], since: "2026-01-01" },
    source_groups: s.source_groups ?? {},
    project_aliases: s.project_aliases ?? {},
    bitrix_portal_url: s.bitrix_portal_url ?? "https://crm.biograpi.ge",
  };
}

let cache: { at: number; key: string; p: Promise<SalesData> } | null = null;
let accessSeen = "";
let purgedLegacy = false;

async function salesCacheKey(): Promise<string> {
  const { data: sess } = await sb().auth.getSession();
  const uid = sess.session?.user.id ?? "anon";
  if (!sess.session?.user.id) return `sales:v7:${uid}:anon`;
  const { data } = await sb().from("profiles").select("updated_at,role,can_view_pii,can_export,project_scope,reports").eq("id", sess.session.user.id).maybeSingle();
  return `sales:v7:${uid}:${accessCacheStamp(data)}`;
}

function rangeToken(query: SalesQuery): string {
  return `${query.from ?? "*"}..${query.to ?? "*"}:${query.includeActiveBooked ? "b" : "0"}`;
}

export const api = {
  /** გაყიდვების მონაცემები — 2 წუთით ქეშირდება (ადმინის ცვლილებები ქეშს ასუფთავებს). */
  noteAccess(profile: { updated_at?: string | null; role?: string | null; can_view_pii?: boolean | null; can_export?: boolean | null; project_scope?: string[] | null; reports?: string[] | null } | null) {
    const next = accessCacheStamp(profile);
    if (next !== accessSeen) {
      accessSeen = next;
      cache = null;
    }
  },

  /** query-ს გარეშე — მიმდინარე თბილისის თვე და ღია ჯავშნები. */
  salesData(force = false, query: SalesQuery = defaultSalesQuery()): Promise<SalesData> {
    if (isDemo) return Promise.resolve(demo());
    return (async () => {
      const key = `${await salesCacheKey()}:${rangeToken(query)}`;
      if (!force && cache && cache.key === key && Date.now() - cache.at < 120_000) return cache.p;
      const p = api._loadSales(force, key, query);
      cache = { at: Date.now(), key, p };
      p.catch(() => { if (cache?.p === p) cache = null; });
      return p;
    })();
  },

  /** მცირე ცხრილები ყოველთვის ახლიდან; დიდი (გარიგებები, ისტორია, პროდუქტები, ტასკები) —
   *  ბრაუზერის ქეშიდან, თუ სინქრონიზაციის შემდეგ არაფერი შეცვლილა (stamp ემთხვევა). */
  async _loadSales(force = false, cacheKey?: string, query: SalesQuery = defaultSalesQuery()): Promise<SalesData> {
    // მცირე ცხრილები — თითო ერთი მოთხოვნით (1000 ჩანაწერზე ნაკლებია)
    const plain = async <T,>(table: string, select: string, order?: string): Promise<T[]> => {
      let q = sb().from(table).select(select);
      if (order) q = q.order(order);
      const { data, error } = await q;
      if (error) throw new Error(`${table}: ${error.message}`);
      return (data ?? []) as T[];
    };
    const small = Promise.all([
      plain<Stage>("bx_stages", "*", "sort"),
      loadSettings(),
      plain<any>("holidays", "day"),
      plain<any>("bx_field_map", "key,field_code,label_ka"),
    ]);
    if (!purgedLegacy) {
      purgedLegacy = true;
      void idbDeletePrefix("sales:v1:");
      void idbDeletePrefix("sales:v4:");
      void idbDeletePrefix("sales:v5:");
      void idbDeletePrefix("sales:v6:");
    }
    const key = cacheKey ?? await salesCacheKey();
    type Big = Pick<SalesData, "deals" | "history" | "products" | "tasks">;
    const [stamp, cached] = await Promise.all([dataStamp(), force ? Promise.resolve(null) : idbGet<{ stamp: string; data: Big }>(key)]);
    let big: Big | null = null;
    performance.mark("sales:stamp+idb");
    if (!force && stamp && cached && cached.stamp === stamp) big = cached.data;
    const cachedBig = big;
    if (!big) {
      // ჯერ გარიგებები (keyset, ერთი გვერდი). ფანჯარაზე შვილი ცხრილები მხოლოდ ამ id-ებით.
      const deals = await fetchDealsSafe(query);
      const dealIds = salesQueryIsBounded(query)
        ? [...new Set(deals.map((row) => Number(row.id)).filter((id) => Number.isFinite(id)))]
        : null;
      const [history, products, tasks] = await Promise.all([
        // სრული ისტორია, since/CREATED_TIME-ის გარეშე — ღია ჯავშანიც და UC_JZUOYF-იც, რომ ხელახალი შესვლა ზუსტი იყოს.
        fetchForDeals<any>("deal_stage_history", "id,deal_id,stage_id,category_id,type_id,created_time", "id", dealIds),
        fetchForDeals<any>("deal_products", "*", "row_id", dealIds),
        fetchForDeals<any>("deal_tasks", "id,deal_id,kind,title,responsible_id,status,created_at,deadline,closed_at", "id", dealIds).catch(() => []),
      ]);
      big = { deals, history, products, tasks };
      if (stamp) void idbSet(key, { stamp, data: big });
    }
    const [stages, settings, holidays, fieldMap] = await small;
    performance.mark(big === cachedBig ? "sales:data-cache" : "sales:data-network");
    return { ...big, stages, settings, holidays: holidays.map((h) => h.day), fieldMap, syncedAt: syncedAtFromStamp(stamp) };
  },

  invalidate() { cache = null; void idbClear(); },

  // ---------------- users (admin)
  async users(): Promise<AdminUser[]> {
    if (isDemo) {
      if (!canManageUsers(getDemoActor())) throw new Error("მომხმარებლების მართვა მხოლოდ სუპერ ადმინისტრატორს შეუძლია");
      return demoUsers;
    }
    return (await fn("admin-users", { action: "list" })).users;
  },
  invite: (p: UserDraft) =>
    isDemo ? demoOk() : fn("admin-users", { action: "invite", redirect_to: siteUrl(), ...p }),
  /** მოწვევის ბმული SMTP-ის გარეშე. user_id-ით — ახალი ბმული არსებულ მომხმარებელზე. */
  inviteByLink: (p: UserDraft) =>
    isDemo
      ? demoOk({ user: { id: "demo", email: p.email, full_name: p.full_name, role: p.role }, invite_link: `${siteUrl()}#type=invite`, kind: "invite" as const })
      : fn("admin-users", { action: "invite_link", redirect_to: siteUrl(), ...p }),
  authLink: (user_id: string) =>
    isDemo
      ? demoOk({ user: { id: user_id }, invite_link: `${siteUrl()}#type=recovery`, kind: "recovery" as const })
      : fn("admin-users", { action: "invite_link", user_id, redirect_to: siteUrl() }),
  /** დადასტურებული ანგარიში დროებითი პაროლით — ელ-ფოსტა არ იგზავნება. */
  createWithPassword: (p: UserDraft & { password: string }) =>
    isDemo
      ? demoOk({ user: { id: "demo", email: p.email, full_name: p.full_name, role: p.role } })
      : fn("admin-users", { action: "create_with_password", ...p }),
  updateUser: (user_id: string, patch: Partial<AdminUser>) => (isDemo ? demoOk() : fn("admin-users", { action: "update", user_id, ...patch })),
  setPassword: (user_id: string, password: string) => (isDemo ? demoOk() : fn("admin-users", { action: "set_password", user_id, password })),
  resend: (user_id: string) => (isDemo ? demoOk() : fn("admin-users", { action: "resend", user_id, redirect_to: siteUrl() })),
  deleteUser: (user_id: string) => (isDemo ? demoOk() : fn("admin-users", { action: "delete", user_id })),

  // ---------------- sync (admin)
  sync: (action: "run" | "reset" | "remap" | "test" | "schedule", extra: Record<string, unknown> = {}) => {
    cache = null;
    if (action === "run" || action === "reset" || action === "remap") api.invalidate();
    return isDemo ? demoOk({ done: true, stats: { deals: 0 } }) : fn("bitrix-sync", { action, ...extra });
  },
  async syncRuns() {
    if (isDemo) return [{ id: 1, started_at: new Date().toISOString(), finished_at: new Date().toISOString(), trigger: "cron", status: "done", phase: "done", message: "სადემონსტრაციო რეჟიმი", stats: { deals: 1400 } }];
    const { data, error } = await sb().from("sync_runs").select("*").order("id", { ascending: false }).limit(15);
    if (error) throw error;
    return data ?? [];
  },
  async syncSchedule(): Promise<number> {
    if (isDemo) return 1440;
    const { data } = await sb().rpc("bitrix_sync_schedule");
    return Number(data ?? 0);
  },
  async syncState() {
    if (isDemo) return { history_mode: "bitrix" };
    const { data } = await sb().from("sync_state").select("key,value").eq("key", "persist").maybeSingle();
    return data?.value ?? {};
  },
  async bxFields(): Promise<{ code: string; label: string; type: string }[]> {
    if (isDemo) return [{ code: "UF_CRM_DEMO_1", label: "პროექტი", type: "enumeration" }, { code: "UF_CRM_DEMO_2", label: "რა არხით გაიგო ინფორმაცია", type: "enumeration" }];
    return fetchAll("bx_fields", "code,label,type", (q) => q.order("label"));
  },

  // ---------------- settings (admin, RLS)
  async saveSetting(key: keyof Settings, value: unknown) {
    if (isDemo) { (demo().settings as any)[key] = value; return; }
    cache = null;
    const { error } = await sb().from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw error;
  },
  async setStageGroup(id: string, grp: Group) {
    if (isDemo) { const s = demo().stages.find((x) => x.id === id); if (s) { s.grp = grp; s.grp_locked = true; } return; }
    cache = null;
    const { error } = await sb().from("bx_stages").update({ grp, grp_locked: true }).eq("id", id);
    if (error) throw error;
  },
  async setFieldMap(key: string, field_code: string | null) {
    if (isDemo) return;
    cache = null;
    const { error } = await sb().from("bx_field_map").update({ field_code, auto: false }).eq("key", key);
    if (error) throw error;
  },
  async addHoliday(day: string, name: string) {
    if (isDemo) { demo().holidays.push(day); return; }
    cache = null;
    const { error } = await sb().from("holidays").upsert({ day, name });
    if (error) throw error;
  },
  async removeHoliday(day: string) {
    if (isDemo) { demo().holidays = demo().holidays.filter((d) => d !== day); return; }
    cache = null;
    const { error } = await sb().from("holidays").delete().eq("day", day);
    if (error) throw error;
  },
  async holidays(): Promise<{ day: string; name: string }[]> {
    if (isDemo) return demo().holidays.map((d) => ({ day: d, name: "" }));
    return fetchAll("holidays", "day,name", (q) => q.order("day"));
  },

  async bookingReads(): Promise<number[]> {
    if (isDemo) return readDemoBookingReads();
    const { data: sess } = await sb().auth.getSession();
    const userId = sess.session?.user.id;
    if (!userId) return [];
    const { data, error } = await sb().from("booking_sla_notification_reads").select("deal_id").eq("user_id", userId);
    if (error) throw error;
    return (data ?? []).map((row: { deal_id: number }) => Number(row.deal_id));
  },

  async markBookingReads(dealIds: number[]) {
    const ids = [...new Set(dealIds.map(Number).filter((id) => Number.isFinite(id)))];
    if (!ids.length) return;
    if (isDemo) { writeDemoBookingReads(ids); return; }
    const { data: sess } = await sb().auth.getSession();
    const userId = sess.session?.user.id;
    if (!userId) throw new Error("სესია ვერ მოიძებნა");
    const rows = ids.map((deal_id) => ({ user_id: userId, deal_id, read_at: new Date().toISOString() }));
    const { error } = await sb().from("booking_sla_notification_reads").upsert(rows);
    if (error) throw error;
  },

  async setBookingComment(dealId: number, comment: string) {
    const text = comment.trim();
    if (isDemo) {
      const deal = demo().deals.find((row) => row.id === dealId);
      if (deal) deal.booking_comment = text || null;
      demoCache = demo();
      return;
    }
    const { error } = await sb().rpc("set_booking_comment", { p_deal_id: dealId, p_comment: text });
    if (error) throw error;
    api.invalidate();
  },
};

async function fn(name: string, body: Record<string, unknown>) {
  const { data, error } = await sb().functions.invoke(name, { body });
  if (error) {
    let msg = error.message;
    try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error; } catch { /* */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
const demoOk = (x: any = { ok: true }) => new Promise<any>((r) => setTimeout(() => r(x), 300));

type UserDraft = {
  email: string; full_name: string; role: string; modules: string[]; reports?: string[];
  project_scope?: string[]; can_export?: boolean; can_view_pii?: boolean;
};

const DEMO_READS_KEY = "biograpi-booking-sla-reads";
function readDemoBookingReads(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_READS_KEY) || "[]");
    return Array.isArray(raw) ? raw.map(Number).filter((id) => Number.isFinite(id)) : [];
  } catch { return []; }
}
function writeDemoBookingReads(ids: number[]) {
  const next = [...new Set([...readDemoBookingReads(), ...ids])];
  try { localStorage.setItem(DEMO_READS_KEY, JSON.stringify(next)); } catch { /* */ }
  window.dispatchEvent(new CustomEvent("booking-sla-reads"));
}
