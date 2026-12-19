import { isDemo, siteUrl, supabase } from "./supabase";
import { demoSalesData, demoUsers } from "./demo";
import { getDemoActor } from "./demoSession";
import { accessCacheStamp, canManageUsers, canViewPii, scannerSafeAuthLink } from "./domain";
import { idbClear, idbDeletePrefix, idbGet, idbSet } from "./idbcache";
import { mapLimit } from "./mapLimit";
import { defaultSalesQuery, salesQueryIsBounded, type SalesQuery } from "./salesRange";
import { AdminUser, Group, SalesData, Settings, Stage } from "./types";
import {
  assembleMonth,
  demoDeltas,
  demoMonthPayload,
  demoMonthlyKpis,
  demoStageHistory,
  normalizeDelta,
  normalizeMonthlyKpi,
  withHistoryTimestamps,
  type MonthlyKpiAll,
  type StageHistoryEvent,
} from "./digitalSales";
import { demoMarketingDeals } from "./marketingDemo";
import { demographicsFromDeals, parseMarketingDemographics, type MarketingDemographicsPayload } from "./marketingDemographics";
import { parseContactDealsReport, type ContactDealsReport } from "./contactDeals";
import { demoContactDeals } from "./contactDealsDemo";
import { demoColdLeads, parseColdLeadsReport, type ColdLeadsQuery, type ColdLeadsReport } from "./coldLeads";
import { demoFinancePayload, FINANCE_YEAR, type FinancePayload } from "./financePayments";
import { demoOverduePayload, type OverduePayload } from "./overdueTranches";
import { demoQualityPayload, parseQualityPayload, qualityRpcArgs, type QualityFilters, type QualityPayload } from "./crmQuality";
import { demoClient360Payload, type Client360Payload } from "./client360";
import { demoAptPayload, parseAptPayload, type AptPayload } from "./apartmentCheck";
import { parseUsage, type UsagePayload } from "./reportUsage";
import { parseTemplates, type RoleTemplate, type RoleTemplateDraft } from "./adminGrants";
import type { AuditRow, SyncHealth } from "./adminAudit";
import { MARKETING_PAGE, MARKETING_PAGE_CAP, normalizeMarketingDeal, type MarketingDateMode, type MarketingDeal } from "./marketingDeals";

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

const DIGITAL_MONTH_PAGE = 1000;
/** 50 გვერდი × 1000. PostgREST ერთ RPC-ს 1000 სტრიქონზე ჭრის; ზღვარი უსასრულო ციკლს კეტავს. */
const DIGITAL_MONTH_PAGE_CAP = 50;

/** `digital_sales_month_deals` deal_id-ის მიხედვით, 1000-იან გვერდებად, სანამ გვერდი სრულად არ ამოიწურება. */
async function fetchDigitalMonthDeals(month: string, live: boolean): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let page = 0; page < DIGITAL_MONTH_PAGE_CAP; page++) {
    const from = page * DIGITAL_MONTH_PAGE;
    const { data, error } = await sb()
      .rpc("digital_sales_month_deals", { p_month: month, p_live: live })
      .order("deal_id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < DIGITAL_MONTH_PAGE) return out;
  }
  throw new Error("digital_sales_month_deals: გვერდების ლიმიტი ამოიწურა");
}

/** `marketing_deal_attribution` deal_id-ის მიხედვით, 1000-იან გვერდებად. */
async function fetchMarketingDeals(from: string, to: string, mode: MarketingDateMode): Promise<MarketingDeal[]> {
  const out: MarketingDeal[] = [];
  for (let page = 0; page < MARKETING_PAGE_CAP; page++) {
    const start = page * MARKETING_PAGE;
    const { data, error } = await sb()
      .rpc("marketing_deal_attribution", { p_from: from, p_to: to, p_date_mode: mode })
      .order("deal_id", { ascending: true })
      .range(start, start + MARKETING_PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
    out.push(...rows.map(normalizeMarketingDeal));
    if (rows.length < MARKETING_PAGE) return out;
  }
  throw new Error("marketing_deal_attribution: გვერდების ლიმიტი ამოიწურა");
}

/** `marketing_demographics` ერთი jsonb-ა. გვერდება არ სჭირდება — მხოლოდ რაოდენობებია. */
async function fetchMarketingDemographics(from: string, to: string, mode: MarketingDateMode): Promise<MarketingDemographicsPayload> {
  const { data, error } = await sb().rpc("marketing_demographics", { p_from: from, p_to: to, p_date_mode: mode });
  if (error) throw new Error(error.message);
  return parseMarketingDemographics(data);
}

const DEALS_PAGE = 1000;
/** 100 გვერდი × 1000. ცოცხალი ბაზა ~23000 გარიგებაა; ზღვარი უსასრულო ციკლს კეტავს. */
const DEALS_SAFE_PAGE_CAP = 100;
const CHILD_ID_CHUNK = 200;
const CHILD_CHUNK_CONCURRENCY = 4;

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
  const chunks: number[][] = [];
  for (let i = 0; i < dealIds.length; i += CHILD_ID_CHUNK) chunks.push(dealIds.slice(i, i + CHILD_ID_CHUNK));
  // 4 ნაწილი ერთდროულად (ადრე — თანმიმდევრულად). სამი ცხრილი ისედაც პარალელურად მოდის, ასე ≤ 12 მოთხოვნა ერთად.
  const parts = (await mapLimit(chunks, CHILD_CHUNK_CONCURRENCY, (ids) => fetchAll<T>(table, select, (q) => q.in("deal_id", ids).order(orderCol)))).flat();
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

/** მეხსიერების ქეში რამდენიმე პერიოდზე (LRU, MEMO_KEYS ჩანაწერი): შეტყობინებების ზარი (მიმდინარე თვე)
 *  და გაყიდვების გვერდი (სხვა პერიოდი) ერთმანეთს აღარ აძევებს. `cache = null` მთლიანად ასუფთავებს. */
let cache: Map<string, { at: number; p: Promise<SalesData> }> | null = null;
const MEMO_KEYS = 4;
let accessSeen = "";
let demoTemplates: RoleTemplate[] = [];
let purgedLegacy = false;

async function salesCacheKey(): Promise<string> {
  const { data: sess } = await sb().auth.getSession();
  const uid = sess.session?.user.id ?? "anon";
  if (!sess.session?.user.id) return `sales:v7:${uid}:anon`;
  const { data } = await sb().from("profiles").select("updated_at,role,can_view_pii,can_export,can_view_pii_until,can_export_until,project_scope,reports").eq("id", sess.session.user.id).maybeSingle();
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
      const hit = cache?.get(key);
      if (!force && hit && Date.now() - hit.at < 120_000) {
        cache!.delete(key); cache!.set(key, hit); // LRU: ბოლოს გამოყენებული ბოლოში
        return hit.p;
      }
      const p = api._loadSales(force, key, query);
      if (!cache) cache = new Map();
      cache.delete(key);
      cache.set(key, { at: Date.now(), p });
      while (cache.size > MEMO_KEYS) cache.delete(cache.keys().next().value as string);
      p.catch(() => { const memo = cache; if (memo && memo.get(key)?.p === p) memo.delete(key); });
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

  /**
   * RP-42 „კონტაქტის გარიგებები“: ერთი RPC, ერთი jsonb. from/to — თბილისის დღეები (ჩათვლით), "" = ღია საზღვარი.
   * სახელს სერვერი აბრუნებს მხოლოდ can_view_pii()-ით; წვდომა — has_module('sales') + პროექტის სკოპი.
   */
  async contactDealsReport(from: string, to: string): Promise<ContactDealsReport> {
    if (isDemo) return parseContactDealsReport(demoContactDeals(canViewPii(getDemoActor()), from || null, to || null));
    const { data, error } = await sb().rpc("contact_deals_report", { p_from: from || null, p_to: to || null });
    if (error) throw new Error(error.message);
    return parseContactDealsReport(data);
  },

  /** Cold Leads: 2023 წლიდან pipeline-0-ის გარიგებები, სერვერზე გვერდებად. კონტაქტი / ტელეფონი / ელფოსტა მხოლოდ can_view_pii()-ით. */
  async coldLeadsReport(q: ColdLeadsQuery): Promise<ColdLeadsReport> {
    if (isDemo) return demoColdLeads(canViewPii(getDemoActor()), q);
    const { data, error } = await sb().rpc("cold_leads_report", {
      p_limit: q.limit, p_offset: q.offset, p_project: q.project || null, p_stage: q.stage || null, p_q: q.q || null,
    });
    if (error) throw new Error(error.message);
    return parseColdLeadsReport(data);
  },

  /** ფინანსები: Bitrix-ის სია 19 „ჩარიცხვები“ (bx_payments), ერთი წელი. RPC ამოწმებს has_module('finance') + has_report('finance_payments'). */
  async financePayments(year = FINANCE_YEAR): Promise<FinancePayload> {
    if (isDemo) return demoFinancePayload(year);
    const { data, error } = await sb().rpc("finance_payments_report", { p_year: year });
    if (error) throw new Error(error.message);
    const out = (data ?? {}) as Partial<FinancePayload>;
    return { year: Number(out.year ?? year), synced_at: out.synced_at ?? null, rows: Array.isArray(out.rows) ? out.rows : [] };
  },

  /** IT & CRM: CRM მონაცემების ხარისხი. RPC ამოწმებს has_module('itcrm') + has_report('crm_data_quality') + ყველა პროექტს. */
  async crmQuality(f: QualityFilters): Promise<QualityPayload> {
    if (isDemo) return parseQualityPayload(demoQualityPayload());
    const { data, error } = await sb().rpc("crm_quality_report", qualityRpcArgs(f));
    if (error) throw new Error(error.message);
    return parseQualityPayload(data);
  },
  /** IT & CRM: Bitrix-იდან ხელახლა წაკითხვა (მხოლოდ სუპერ ადმინი). ერთი ნაბიჯი ~25 წამი; done=false → კიდევ გამოძახება. */
  crmQualityStep: (force: boolean): Promise<{ done: boolean; stage?: string; error?: string; progress?: Record<string, number> }> =>
    isDemo ? demoOk({ done: true }) : fn("bitrix-sync", { action: "quality", force }),

  /** IT & CRM: ბინები Bitrix24 ↔ საიტი. RPC ამოწმებს has_module('itcrm') + has_report('apartment_check'), პროექტები project_allowed()-ით. */
  async apartmentCheck(): Promise<AptPayload> {
    if (isDemo) return demoAptPayload();
    const { data, error } = await sb().rpc("apartment_check_report");
    if (error) throw new Error(error.message);
    return parseAptPayload(data);
  },

  /** ფინანსები: ვადაგადაცილებული პირველი ტრანშები (სია 18 + სია 19). RPC ამოწმებს has_module('finance') + has_report('finance_overdue_tranches'). */
  async financeOverdueTranches(asOf?: string | null): Promise<OverduePayload> {
    if (isDemo) return demoOverduePayload(asOf || new Date().toISOString().slice(0, 10));
    const { data, error } = await sb().rpc("finance_overdue_tranches", { p_as_of: asOf || null });
    if (error) throw new Error(error.message);
    const out = (data ?? {}) as Partial<OverduePayload>;
    return { as_of: String(out.as_of ?? asOf ?? ""), synced_at: out.synced_at ?? null, rows: Array.isArray(out.rows) ? out.rows : [] };
  },

  /** მარკეტინგი: Client 360 View — გაყიდვის 4 ეტაპის გარიგებები. RPC ამოწმებს has_module('marketing') + has_report('marketing_client360'). */
  async marketingClient360(): Promise<Client360Payload> {
    if (isDemo) return demoClient360Payload();
    const { data, error } = await sb().rpc("marketing_client360");
    if (error) throw new Error(error.message);
    const out = (data ?? {}) as Partial<Client360Payload>;
    return { pii: !!out.pii, synced_at: out.synced_at ?? null, payments_synced_at: out.payments_synced_at ?? null, rows: Array.isArray(out.rows) ? out.rows : [] };
  },

  invalidate() { cache = null; void idbClear(); },

  /** ბოლო წარმატებული სინქრონიზაციის დრო (ყველა აქტიური მომხმარებლისთვის). RPC თუ ჯერ არ არის — null. */
  async lastSyncAt(): Promise<string | null> {
    if (isDemo) return new Date().toISOString();
    const { data, error } = await sb().rpc("last_successful_sync_at");
    if (error || data == null) return null;
    return String(data);
  },

  /** მხოლოდ app_settings (ადმინის ფორმებისთვის) — გაყიდვების მთელი მონაცემის ჩატვირთვის გარეშე. */
  async settings(): Promise<Settings> {
    if (isDemo) return demo().settings;
    return loadSettings();
  },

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
      ? demoOk({
        user: { id: "demo", email: p.email, full_name: p.full_name, role: p.role },
        invite_link: scannerSafeAuthLink(siteUrl(), { hashedToken: "demo-invite", type: "invite", email: p.email }),
        code: "123456",
        kind: "invite" as const,
      })
      : fn("admin-users", { action: "invite_link", redirect_to: siteUrl(), ...p }),
  authLink: (user_id: string, email = "user@biograpi.ge") =>
    isDemo
      ? demoOk({
        user: { id: user_id, email },
        invite_link: scannerSafeAuthLink(siteUrl(), { hashedToken: "demo-recovery", type: "recovery", email }),
        code: "654321",
        kind: "recovery" as const,
      })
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
  /** რეპორტის გახსნის აღრიცხვა (fire-and-forget): შეცდომა მომხმარებელს არ უჩანს. */
  async logView(path: string): Promise<void> {
    if (isDemo || !supabase) return;
    try { await sb().rpc("log_report_view", { p_path: path }); } catch { /* აღრიცხვა არასავალდებულოა */ }
  },
  async reportUsage(days: number): Promise<UsagePayload> {
    if (isDemo) return parseUsage({ days, since: null, by_path: [{ path: "/sales/overview", views: 42, users: 7, last: new Date().toISOString() }], by_user: [] });
    const { data, error } = await sb().rpc("report_usage", { p_days: days });
    if (error) throw new Error(error.message);
    return parseUsage(data);
  },
  async adminAudit(before?: number | null): Promise<AuditRow[]> {
    if (isDemo) return [];
    const { data, error } = await sb().rpc("admin_audit_list", { p_limit: 300, p_before: before ?? null });
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? (data as AuditRow[]) : [];
  },
  async roleTemplates(): Promise<RoleTemplate[]> {
    if (isDemo) return demoTemplates;
    const { data, error } = await sb().from("role_templates").select("id,name,role,modules,reports,project_scope,can_export,can_view_pii").order("name");
    if (error) throw new Error(error.message);
    return parseTemplates(data);
  },
  async saveRoleTemplate(t: RoleTemplateDraft): Promise<void> {
    if (isDemo) { demoTemplates = [...demoTemplates, { ...t, id: Date.now() }]; return; }
    const { error } = await sb().from("role_templates").insert(t);
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "ამ სახელით შაბლონი უკვე არსებობს" : error.message);
  },
  async deleteRoleTemplate(id: number): Promise<void> {
    if (isDemo) { demoTemplates = demoTemplates.filter((x) => x.id !== id); return; }
    const { error } = await sb().from("role_templates").delete().eq("id", id);
    if (error) throw new Error(error.message);
  },
  async syncHealth(): Promise<SyncHealth | null> {
    if (isDemo) return null;
    const { data, error } = await sb().rpc("sync_health");
    if (error) throw new Error(error.message);
    return (data ?? null) as SyncHealth | null;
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

  /** შეტყობინებების ზარი: მხოლოდ აქტიური ჯავშნები, მათი ისტორია და ეტაპები (booking_notice_deals RPC). */
  async bookingNotices(): Promise<Pick<SalesData, "deals" | "history" | "stages" | "settings">> {
    if (isDemo) return api.salesData();
    const [{ data, error }, settings] = await Promise.all([sb().rpc("booking_notice_deals"), loadSettings()]);
    if (error) throw error;
    const payload = (data ?? {}) as { deals?: any[]; history?: any[]; stages?: any[] };
    const deals = (payload.deals ?? []).map((deal) => ({ ...deal, apartment: null, contact_name: null }));
    return { deals, history: payload.history ?? [], stages: payload.stages ?? [], settings } as Pick<SalesData, "deals" | "history" | "stages" | "settings">;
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

  async notificationReads(): Promise<string[]> {
    if (isDemo) return readDemoNotificationReads();
    const { data: sess } = await sb().auth.getSession();
    const userId = sess.session?.user.id;
    if (!userId) return [];
    const { data, error } = await sb().from("notification_reads").select("event_key").eq("user_id", userId);
    if (error) throw error;
    return (data ?? []).map((row: { event_key: string }) => String(row.event_key));
  },

  async markNotificationsRead(keys: string[]) {
    const unique = [...new Set(keys.map((key) => String(key).trim()).filter(Boolean))];
    if (!unique.length) return;
    if (isDemo) { writeDemoNotificationReads(unique); return; }
    const { data: sess } = await sb().auth.getSession();
    const userId = sess.session?.user.id;
    if (!userId) throw new Error("სესია ვერ მოიძებნა");
    const readAt = new Date().toISOString();
    const chunk = 200;
    for (let i = 0; i < unique.length; i += chunk) {
      const rows = unique.slice(i, i + chunk).map((event_key) => ({ user_id: userId, event_key, read_at: readAt }));
      const { error } = await sb().from("notification_reads").upsert(rows, { onConflict: "user_id,event_key", ignoreDuplicates: true });
      if (error) throw error;
    }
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
    // RPC deals.synced_at-ს ანახლებს, ამიტომ deals_safe_stamp იცვლება და IndexedDB-ის ჩანაწერი
    // შემდეგ ჩატვირთვაზე თავად ძველდება. მთელი ქეშის წაშლა (idbClear) აღარ სჭირდება — მხოლოდ მეხსიერება.
    cache = null;
  },

  async digitalMonthlyKpis() {
    if (isDemo) return demoMonthlyKpis();
    const { data, error } = await sb().rpc("digital_sales_monthly_kpis", { p_from: "2026-01-01", p_to: null });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Record<string, unknown>[]).map(normalizeMonthlyKpi);
  },

  /** ყველა წყაროს თვიური D/F/H/J. null — ფუნქცია ჯერ არ არის ბაზაში; ტრენდი მაშინ დიჯიტალზე რჩება. */
  async digitalMonthlyKpisAll(): Promise<MonthlyKpiAll[] | null> {
    if (isDemo) return null;
    const { data, error } = await sb().rpc("digital_sales_monthly_kpis_all", { p_from: "2026-01-01", p_to: null });
    if (error) return null;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      month: String(r.month).slice(0, 10),
      c: Number(r.c_all ?? 0), dA: Number(r.d_a_all ?? 0), fA: Number(r.f_a_all ?? 0), hA: Number(r.h_a_all ?? 0),
      dB: Number(r.d_b_all ?? 0), fB: Number(r.f_b_all ?? 0), hB: Number(r.h_b_all ?? 0), j: Number(r.j_all ?? 0),
    }));
  },

  async digitalMonth(month: string, live = false) {
    if (isDemo) return demoMonthPayload(month, live);
    const [rows, header] = await Promise.all([
      fetchDigitalMonthDeals(month, live),
      sb().from("digital_sales_snapshots").select("id,is_reconstructed,cutoff_at").eq("month", month).eq("is_current", true).maybeSingle(),
    ]);
    if (header.error) throw new Error(header.error.message);
    const snap = header.data
      ? { id: Number(header.data.id), is_reconstructed: Boolean(header.data.is_reconstructed), cutoff_at: header.data.cutoff_at ?? null }
      : null;
    return assembleMonth(month, live, rows, snap);
  },

  async digitalDeltas(month: string) {
    if (isDemo) {
      const rows = demoDeltas(month).map((row) => {
        const saved = demoDeltaComments.get(row.id);
        return saved === undefined ? row : { ...row, manualComment: saved, status: "reviewed" };
      });
      return withHistoryTimestamps(rows, demoStageHistory(month));
    }
    const { data, error } = await sb().from("digital_sales_snapshot_deltas")
      .select("id,deal_id,change_type,metric,old_value,new_value,kpi_effect,auto_comment_ka,manual_comment,detected_at,status")
      .eq("month", month)
      .order("detected_at", { ascending: false });
    if (error) throw new Error(error.message);
    const deltas = ((data ?? []) as Record<string, unknown>[]).map(normalizeDelta);
    let history: StageHistoryEvent[] = [];
    try { history = await loadStageHistory(deltas.map((row) => row.dealId)); } catch { history = []; }
    return withHistoryTimestamps(deltas, history);
  },

  async digitalSetDeltaComment(id: number, comment: string) {
    const text = comment.trim();
    if (isDemo) { demoDeltaComments.set(id, text); return; }
    const { error } = await sb().rpc("digital_sales_set_delta_comment", { p_delta_id: id, p_comment: text });
    if (error) throw new Error(error.message);
  },

  async digitalRefreeze(month: string) {
    if (isDemo) return null;
    const { data, error } = await sb().rpc("digital_sales_refreeze", { p_month: month });
    if (error) throw new Error(error.message);
    return data;
  },

  async digitalStageNames(): Promise<Record<string, string>> {
    const rows = isDemo
      ? demo().stages.map((stage) => ({ id: stage.id, name: stage.name }))
      : await (async () => {
        const { data, error } = await sb().from("bx_stages").select("id,name");
        if (error) throw new Error(error.message);
        return (data ?? []) as { id: string; name: string | null }[];
      })();
    const out: Record<string, string> = {};
    for (const row of rows) {
      const id = String(row.id ?? "").trim();
      const name = String(row.name ?? "").trim();
      if (id && name && name !== id) out[id] = name;
    }
    return out;
  },

  async marketingDeals(from: string, to: string, dateMode: MarketingDateMode = "created") {
    if (isDemo) {
      const preview = new URLSearchParams(location.search).get("mkt");
      if (preview === "error") throw new Error("demo-error");
      if (preview === "slow") await new Promise((resolve) => setTimeout(resolve, 8000));
      const rows = demoMarketingDeals(from, to, dateMode);
      if (preview === "legacy") return rows.map((row) => ({ ...row, is_waitlist: undefined }));
      return rows;
    }
    return fetchMarketingDeals(from, to, dateMode);
  },

  /** ოდესმე „აქტიურ მოლაპარაკებაზე“ (ან შემდეგ) მისული გარიგებების id-ები, შექმნის თარიღით.
   *  null — ფუნქცია ჯერ არ არის ბაზაში ან შეცდომაა; მაშინ „აქტიური“ სვეტი არ ჩანს. */
  async marketingEverActive(from: string, to: string): Promise<Set<number> | null> {
    if (isDemo) return new Set(demoMarketingDeals(from, to, "created").filter((d) => d.is_booked || d.is_sold || d.deal_id % 3 === 0).map((d) => d.deal_id));
    try {
      const out = new Set<number>();
      for (let page = 0; page < 50; page += 1) {
        const { data, error } = await sb().rpc("marketing_ever_active", { p_from: from, p_to: to }).range(page * 1000, page * 1000 + 999);
        if (error) return null;
        const rows = (data ?? []) as { deal_id: number | string }[];
        for (const row of rows) out.add(Number(row.deal_id));
        if (rows.length < 1000) return out;
      }
      return out;
    } catch {
      return null;
    }
  },

  async marketingDemographics(from: string, to: string, dateMode: MarketingDateMode = "created") {
    if (isDemo) {
      const preview = new URLSearchParams(location.search).get("mkt");
      if (preview === "error") throw new Error("demo-error");
      if (preview === "slow") await new Promise((resolve) => setTimeout(resolve, 8000));
      return demographicsFromDeals(demoMarketingDeals(from, to, dateMode), { from, to, date_mode: dateMode });
    }
    return fetchMarketingDemographics(from, to, dateMode);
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
  project_scope?: string[]; can_export?: boolean; can_view_pii?: boolean; can_export_until?: string | null; can_view_pii_until?: string | null;
};

const demoDeltaComments = new Map<number, string>();

async function loadStageHistory(dealIds: number[]): Promise<StageHistoryEvent[]> {
  const ids = [...new Set(dealIds.filter((id) => Number.isFinite(id)))];
  const out: StageHistoryEvent[] = [];
  const page = 1000;
  for (let i = 0; i < ids.length; i += CHILD_ID_CHUNK) {
    const slice = ids.slice(i, i + CHILD_ID_CHUNK);
    for (let from = 0; ; from += page) {
      const { data, error } = await sb().from("deal_stage_history")
        .select("deal_id,created_time,stage_id")
        .in("deal_id", slice)
        .order("id")
        .range(from, from + page - 1);
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      for (const row of rows) {
        out.push({ deal_id: Number(row.deal_id), created_time: String(row.created_time), stage_id: row.stage_id == null ? null : String(row.stage_id) });
      }
      if (rows.length < page) break;
    }
  }
  return out;
}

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

const DEMO_NOTIFICATION_READS_KEY = "biograpi-notification-reads";
function readDemoNotificationReads(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_NOTIFICATION_READS_KEY) || "[]");
    return Array.isArray(raw) ? [...new Set(raw.map(String).filter(Boolean))] : [];
  } catch { return []; }
}
function writeDemoNotificationReads(keys: string[]) {
  const next = [...new Set([...readDemoNotificationReads(), ...keys])];
  try { localStorage.setItem(DEMO_NOTIFICATION_READS_KEY, JSON.stringify(next)); } catch { /* */ }
}
