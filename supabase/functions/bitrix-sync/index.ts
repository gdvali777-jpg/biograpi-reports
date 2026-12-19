// Bitrix24 → Supabase სინქრონიზაცია.
// იძახებს: ადმინი (JWT) ან pg_cron (x-sync-secret).
// action: run (ნაგულისხმევი) | reset | remap | contacts | schedule | test | quality (IT & CRM: მონაცემების ხარისხი, ცალკე ღამის ციკლი) | brokers (IT & CRM: ბროკერების აუდიტი)
//
// ეტაპები (ერთ გამოძახებაში რამდენიც ეტევა დროის ლიმიტში; დანარჩენი —
// შემდეგ გამოძახებაზე, კურსორი ინახება sync_state-ში):
//   meta    → ეტაპები, წყაროები, UF ველები, თანამშრომლები
//   deals   → გარიგებები (ინკრემენტულად DATE_MODIFY-ით)
//   details → პროდუქტები (ბინის მონაცემები/ფასები), კონტაქტის სახელები
//   history → ეტაპების ისტორია (crm.stagehistory.list) Lead/Cycle Time-სთვის
//   booked_history → აქტიური ჯავშნის და UC_JZUOYF-ის სრული ისტორია, CREATED_TIME-ის გარეშე
//   finish  → ტასკები; სია 19 „ჩარიცხვები“ (2025–2026) → bx_payments; სია 18 „განვადება“ (პირველი ტრანშის ტიპები) → bx_tranches;
//             პროდუქტების კატალოგი → bx_catalog და biograpi.ge-ის ბინების სია → site_apartments (ფასების გადამოწმება)
//            (დღეში ერთხელ, მხოლოდ კითხვა)
import { adminClient, callerProfile, corsHeaders, json } from "../_shared/common.ts";
import { BITRIX_FIELDS, contactRow, BOOKED_STAGE_IDS, DEFAULT_SYNC_PIPELINES, DEFECTIVE_STAGE_ID, SYNC_BUDGET_MS, bitrixDealListFilter, bitrixStageHistoryFilter, canManageUsers, classifyDealType, classifyStageGroup, dedupeBy, bitrixSaysNotFound, isEnumerationField, mergePendingIds, nextModifyWatermark, normalizeChangedDealId, parseBitrixNumber, reconcileDue, reconcileTooMany, redactSyncSecrets, resolveBookedAt, resolveEnumLabel, syncCycleLight, syncPersistNeedsReset, undatedDealListFilter } from "../_shared/domain.ts";
import { CATALOG_SELECT, PRICE_PROJECTS, SITE_BACKEND, SITE_ORIGIN, catalogRow, pageFloorsAndBlocks, priceCheckDue, siteRows, type SiteBlock, type SiteFloor } from "../_shared/priceCheck.ts";
import { CONTACT_PERSONAL_NO, DEAL_PROJECT_FIELD, QUALITY_BATCH, QUALITY_BATCHES_PER_CALL, QUALITY_ID_STEP, cardSections, dealProject, enumTexts, filledOrds, findDuplicates, isDueQuality, nameKey, normEmail, normPersonalNo, normPhone, qualityDay, qualityFields, type BxFieldDef, type QualityField } from "../_shared/crmQuality.ts";
import { BROKER_CONTACT_SELECT, BROKER_DEAL_SELECT, BROKER_FIELDS, BROKER_HISTORY_SELECT, BROKER_SOURCE_IDS, brokerContactRow, brokerDealRow, brokerDue, brokerElementRow, brokerHistoryRow, iblockOf, roleOf, type BrokerKind, type ListFieldDef } from "../_shared/brokerAudit.ts";
import { FIRST_TRANCHE_PLAN_TYPES, PAYMENTS_FROM_YEAR, PAYMENTS_IBLOCK, PAYMENTS_YEAR, PAYMENT_PROPS, TRANCHES_IBLOCK, paymentRow, paymentsDue, paymentsWindowFilter, trancheRow, type EnumLabels } from "../_shared/payments.ts";

/** 25 წმ — მობილური/Safari ქსელი ~118 წამიან გამოძახებას წყვეტს. გაგრძელებას კლიენტი აკეთებს. */
const BUDGET_MS = SYNC_BUDGET_MS;
/** webhook-ის ბაზა: https://portal/rest/<user>/<code>/ — ზედმეტი (მაგ. profile.json) იჭრება. */
function webhookBase(raw: string): string {
  const u = raw.trim();
  const m = u.match(/^(https?:\/\/[^/]+\/rest\/\d+\/[^/?#]+)/);
  return m ? `${m[1]}/` : u.replace(/\/?$/, "/");
}
const BX_BASE = webhookBase(Deno.env.get("BITRIX_WEBHOOK_URL") ?? "");
/** შეცდომის ტექსტი webhook-ის ტოკენისა და SYNC_SECRET-ის გარეშე (sync_runs-ს ყველა ადმინი კითხულობს). */
const safeMsg = (e: unknown) => redactSyncSecrets(e instanceof Error ? e.message : String(e), [BX_BASE, Deno.env.get("SYNC_SECRET")]);
const maskedBase = () => BX_BASE.replace(/(\/rest\/\d+\/)([^/]+)/, (_m, a, code) => `${a}${code.slice(0, 2)}***${code.slice(-2)}`);
const SYNC_SECRET = Deno.env.get("SYNC_SECRET") ?? "";

// ------------------------------------------------------------------ Bitrix
class BxError extends Error {
  constructor(public code: string, msg: string) { super(`${code}: ${msg}`); }
}

function toQuery(obj: unknown, prefix = ""): string[] {
  const out: string[] = [];
  if (obj === null || obj === undefined) return out;
  if (typeof obj === "object") {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const key = prefix ? `${prefix}[${k}]` : k;
      out.push(...toQuery(v, key));
    }
  } else {
    out.push(`${encodeURIComponent(prefix)}=${encodeURIComponent(String(obj))}`);
  }
  return out;
}

async function bx(method: string, params: Record<string, unknown> = {}): Promise<any> {
  if (!BX_BASE || BX_BASE === "/") throw new Error("BITRIX_WEBHOOK_URL არ არის მითითებული (Supabase secrets)");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${BX_BASE}${method}.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const text = await res.text();
    let data: any;
    try { data = JSON.parse(text); } catch { throw new Error(`Bitrix: არავალიდური პასუხი (${res.status}) ${text.slice(0, 200)}`); }
    if (data.error) {
      if (data.error === "QUERY_LIMIT_EXCEEDED" && attempt < 2) { await new Promise((r) => setTimeout(r, 1500)); continue; }
      throw new BxError(String(data.error), String(data.error_description ?? ""));
    }
    return data;
  }
}

/** batch: { key: "method?query" } → { key: result } */
async function bxBatch(cmds: Record<string, string>): Promise<Record<string, any>> {
  const data = await bx("batch", { halt: 0, cmd: cmds });
  const errs = data.result?.result_error;
  if (errs && !Array.isArray(errs) && Object.keys(errs).length) {
    const first = Object.values(errs)[0] as any;
    throw new BxError(first?.error ?? "BATCH", first?.error_description ?? "");
  }
  return data.result?.result ?? {};
}

const cmd = (method: string, params: Record<string, unknown>) => `${method}?${toQuery(params).join("&")}`;

// ------------------------------------------------------------------ helpers
const FIELD_RULES: Record<string, (l: string) => boolean> = {
  channel: (l) => l.includes("რა არხით"),
  info_channel: (l) => l.includes("რა არხით"),
  project: (l) => l === "პროექტი" || l.startsWith("პროექტ"),
  apartment_no: (l) => l.includes("ბინის №") || l.includes("ბინის ნომერი") || l === "ბინა №",
  apartment: (l) => l.includes("ბინის №") || l.includes("ბინის ნომერი") || l === "ბინა №",
  block: (l) => l === "ბლოკი" || l.startsWith("ბლოკ"),
  floor: (l) => l.includes("სართული") && !l.includes("სართულიან"),
  apt_type: (l) => l.includes("ბინის ტიპ") || l.includes("ოთახ"),
  price_sqm: (l) => (l.includes("კვ") || l.includes("მ²") || l.includes("m2")) && (l.includes("ფას") || l.includes("ღირ")),
  area: (l) => l.includes("ფართ") && !l.includes("კომერც"),
  sq_m: (l) => l.includes("ფართ") && !l.includes("კომერც"),
  total_price: (l) => l.includes("ჯამური") || l.includes("სრული ღირებულება") || l.includes("ბინის ღირებულება"),
  price: (l) => l.includes("ბინის ღირებულება") || l.includes("ჯამური") || l.includes("სრული ღირებულება"),
  personal_id: (l) => l.includes("პირადი ნომერი") || l.includes("საიდენტიფიკაციო"),
  commission: (l) => l.includes("საკომისიო"),
  changed_deal_id: (l) => l.includes("changed deal") || l.includes("შეცვლილ") || l.includes("ძველი ხელშ") || l.includes("ცვლილების გარიგ"),
  change_type: (l) => l.includes("ცვლილების ტიპ") || l.includes("change type") || l === "type" || l === "ტიპი",
};

/** იგივე Bitrix-ის ველი რამდენიმე ლოგიკურ სვეტს ავსებს (Excel-ის სქემა + ძველი სახელები). */
const FIELD_ALIASES: [string, string][] = [
  ["info_channel", "channel"],
  ["apartment", "apartment_no"],
  ["sq_m", "area"],
  ["price", "total_price"],
];

const num = (v: unknown) => parseBitrixNumber(v);
const day = (v: unknown) => {
  if (!v) return null;
  const m = String(v).match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
};
function mappedCode(ctx: Ctx, key: string): string | null {
  return ctx.map[key] || (BITRIX_FIELDS as Record<string, string>)[key] || null;
}
const dt = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// ------------------------------------------------------------------ main
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const db = adminClient();

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const viaCron = !!SYNC_SECRET && req.headers.get("x-sync-secret") === SYNC_SECRET;
  if (!viaCron) {
    const me = await callerProfile(req, db);
    if (!canManageUsers(me)) return json({ error: "წვდომა აკრძალულია" }, 403);
  }
  const action = body.action ?? "run";

  try {
    if (action === "test") {
      let scope: unknown = null;
      try { scope = (await bx("scope")).result; } catch (e) { scope = `scope: ${safeMsg(e)}`; }
      try {
        const r = await bx("crm.deal.list", { select: ["ID"], start: -1, order: { ID: "DESC" } });
        return json({ ok: true, sample: r.result?.[0] ?? null, webhook: maskedBase(), scope });
      } catch (e) {
        return json({ error: `${safeMsg(e)} · webhook: ${maskedBase()} · scope: ${redactSyncSecrets(JSON.stringify(scope))}` }, 500);
      }
    }
    if (action === "schedule") {
      if (!SYNC_SECRET) return json({ error: "SYNC_SECRET არ არის მითითებული (Supabase secrets)" }, 400);
      const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/bitrix-sync`;
      const { data, error } = await db.rpc("schedule_bitrix_sync", { p_url: url, p_secret: SYNC_SECRET, p_minutes: Number(body.minutes ?? 0) });
      if (error) throw error;
      return json({ ok: true, result: data });
    }
    if (action === "reset") {
      await db.from("sync_state").delete().neq("key", "");
      return json({ ok: true });
    }
    if (action === "remap") return json(await remapAll(db, Number(body.from_id ?? 0)));
    if (action === "contacts") return json(await backfillContacts(db, Number(body.from_id ?? 0)));
    if (action === "payments") {
      const t0 = Date.now();
      return json(await syncPayments(db, () => Date.now() - t0 > BUDGET_MS, true));
    }
    if (action === "tranches") {
      const t0 = Date.now();
      return json(await syncTranches(db, () => Date.now() - t0 > BUDGET_MS, true));
    }
    if (action === "quality") {
      const t0 = Date.now();
      return json(await syncCrmQuality(db, () => Date.now() - t0 > BUDGET_MS, !viaCron && !!body.force));
    }
    if (action === "brokers") {
      const t0 = Date.now();
      return json(await syncBrokerAudit(db, () => Date.now() - t0 > BUDGET_MS, !viaCron && !!body.force));
    }
    if (action === "prices") {
      const t0 = Date.now();
      return json(await syncPriceCheck(db, () => Date.now() - t0 > BUDGET_MS, true));
    }
    const light = viaCron && body.light === true;
    return json(await runSync(db, light ? "hourly" : viaCron ? "cron" : "manual", !!body.force, light));
  } catch (e) {
    return json({ error: safeMsg(e) }, 500);
  }
});

// ------------------------------------------------------------------ state
async function getState(db: any, key: string, def: any) {
  const { data } = await db.from("sync_state").select("value").eq("key", key).maybeSingle();
  return data?.value ?? def;
}
async function setState(db: any, key: string, value: any) {
  await db.from("sync_state").upsert({ key, value, updated_at: new Date().toISOString() });
}
/** ცნობილი PK. ერთ batch-ში დუბლი იგივე ON CONFLICT შეცდომას იძლევა, რაც deal_products-ზე. */
const UPSERT_PK: Record<string, string> = {
  deal_stage_history: "id",
  deal_tasks: "id",
};

async function upsert(db: any, table: string, rows: any[], onConflict?: string) {
  const pk = UPSERT_PK[table];
  const unique = pk ? dedupeBy(rows, (row) => row[pk]) : rows;
  for (const part of chunk(unique, 500)) {
    const { error } = await db.from(table).upsert(part, onConflict ? { onConflict } : undefined);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

type Ctx = {
  fields: Map<string, any>;
  map: Record<string, string | null>;
  users: Map<number, string>;
  sources: Map<string, string>;
};

async function loadCtx(db: any): Promise<Ctx> {
  const [{ data: f }, { data: m }, { data: u }, { data: s }] = await Promise.all([
    db.from("bx_fields").select("*"),
    db.from("bx_field_map").select("*"),
    db.from("bx_users").select("id,name"),
    db.from("bx_sources").select("id,name"),
  ]);
  return {
    fields: new Map((f ?? []).map((x: any) => [x.code, x])),
    map: Object.fromEntries((m ?? []).map((x: any) => [x.key, x.field_code])),
    users: new Map((u ?? []).map((x: any) => [x.id, x.name])),
    sources: new Map((s ?? []).map((x: any) => [x.id, x.name])),
  };
}

function fieldValue(ctx: Ctx, raw: any, code: string | null): string | null {
  if (!code) return null;
  const v = raw[code];
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return null;
  const f = ctx.fields.get(code);
  // enumeration (მათ შორის UF_CRM_1684838976302 / info_channel) — ID → ლეიბლი bx_fields.items-იდან.
  // ახალი Bitrix-ის მნიშვნელობა კოდის ცვლილებას არ საჭიროებს. ცარიელი რჩება null, უცნობი ID — ნედლი ტექსტი.
  if (isEnumerationField(f)) return resolveEnumLabel(v, f?.items);
  const one = (x: any): string => {
    if (f?.type === "employee") return ctx.users.get(Number(x)) ?? String(x);
    if (f?.type === "boolean") return String(x) === "1" ? "კი" : "არა";
    if (f?.type === "money") return String(x).split("|")[0];
    return String(x);
  };
  return Array.isArray(v) ? v.map(one).join(", ") : one(v);
}

function mapDeal(ctx: Ctx, d: any) {
  const fv = (k: string) => fieldValue(ctx, d, mappedCode(ctx, k));
  const categoryId = Number(d.CATEGORY_ID ?? 0);
  const stageId = d.STAGE_ID ?? null;
  const changedDealId = normalizeChangedDealId(fv("changed_deal_id"));
  const changeType = fv("change_type");
  const infoChannel = fv("info_channel") ?? fv("channel");
  const apartment = fv("apartment") ?? fv("apartment_no");
  const sqm = num(fv("sq_m")) ?? num(fv("area"));
  const opportunity = num(d.OPPORTUNITY);
  const price = opportunity ?? num(fv("price")) ?? num(fv("total_price"));
  return {
    id: Number(d.ID),
    title: d.TITLE ?? null,
    category_id: categoryId,
    stage_id: stageId,
    type_id: d.TYPE_ID ?? null,
    source_id: d.SOURCE_ID ?? null,
    source_name: d.SOURCE_ID ? (ctx.sources.get(d.SOURCE_ID) ?? d.SOURCE_ID) : null,
    channel: fv("channel") ?? infoChannel,
    info_channel: infoChannel,
    project_raw: fv("project"),
    block: fv("block"),
    floor: fv("floor"),
    apartment_no: fv("apartment_no") ?? apartment,
    apartment,
    apt_type: fv("apt_type"),
    area: num(fv("area")) ?? sqm,
    sq_m: sqm,
    price_sqm: num(fv("price_sqm")),
    total_price: num(fv("total_price")) ?? price,
    price,
    personal_id: fv("personal_id"),
    commission: num(fv("commission")),
    cancel_commission: num(fv("cancel_commission")),
    cancel_penalty: num(fv("cancel_penalty")),
    cancel_type: fv("cancel_type"),
    product_type: fv("product_type"),
    changed_deal_id: changedDealId,
    change_type: changeType,
    change_date: day(fv("change_date")),
    reservation_deadline: day(fv("reservation_deadline")) ?? day(d[BITRIX_FIELDS.reservation_deadline]),
    deal_type: classifyDealType({ stageId, categoryId }),
    amount: opportunity,
    currency: d.CURRENCY_ID ?? null,
    assigned_by_id: d.ASSIGNED_BY_ID ? Number(d.ASSIGNED_BY_ID) : null,
    assigned_name: d.ASSIGNED_BY_ID ? (ctx.users.get(Number(d.ASSIGNED_BY_ID)) ?? null) : null,
    contact_id: d.CONTACT_ID ? Number(d.CONTACT_ID) : null,
    comments: d.COMMENTS ? String(d.COMMENTS).replace(/\[\/?[a-z]+[^\]]*\]/gi, "").trim() : null,
    utm_source: d.UTM_SOURCE ?? null,
    utm_medium: d.UTM_MEDIUM ?? null,
    utm_campaign: d.UTM_CAMPAIGN ?? null,
    utm_content: d.UTM_CONTENT ?? null,
    utm_term: d.UTM_TERM ?? null,
    date_create: dt(d.DATE_CREATE),
    begindate: dt(d.BEGINDATE),
    closedate: dt(d.CLOSEDATE),
    date_modify: dt(d.DATE_MODIFY),
    closed: d.CLOSED === "Y",
    raw: d,
    synced_at: new Date().toISOString(),
  };
}

// ------------------------------------------------------------------ phases
async function phaseMeta(db: any, cats: number[]) {
  // ეტაპები
  const entityIds = cats.map((c) => (c === 0 ? "DEAL_STAGE" : `DEAL_STAGE_${c}`));
  const stages: any[] = [];
  for (const ent of entityIds) {
    const r = await bx("crm.status.list", { filter: { ENTITY_ID: ent }, order: { SORT: "ASC" } });
    for (const s of r.result ?? []) {
      stages.push({
        id: s.STATUS_ID, category_id: Number(s.CATEGORY_ID ?? (ent === "DEAL_STAGE" ? 0 : ent.split("_").pop())),
        name: s.NAME, sort: Number(s.SORT ?? 0),
        semantics: s.EXTRA?.SEMANTICS ?? s.SEMANTICS ?? null, color: s.EXTRA?.COLOR ?? s.COLOR ?? null,
      });
    }
  }
  const { data: existing } = await db.from("bx_stages").select("id,grp,grp_locked");
  const ex = new Map((existing ?? []).map((x: any) => [x.id, x]));
  await upsert(db, "bx_stages", stages.map((s) => {
    const e: any = ex.get(s.id);
    return { ...s, grp: e?.grp_locked ? e.grp : classifyStageGroup(s.id, s.name, s.semantics, s.category_id), grp_locked: e?.grp_locked ?? false };
  }));

  // წყაროები
  const src = await bx("crm.status.list", { filter: { ENTITY_ID: "SOURCE" } });
  await upsert(db, "bx_sources", (src.result ?? []).map((s: any) => ({ id: s.STATUS_ID, name: s.NAME })));

  // UF ველები + ავტომატური შესაბამისობა.
  // UF_CRM_1684838976302 (რა არხით გაიგო) აქვე ინახავს items-ს, რომ info_channel და channel ლეიბლად ჩაიწეროს.
  const fr = await bx("crm.deal.fields");
  const fields = Object.entries(fr.result ?? {})
    .filter(([code]) => code.startsWith("UF_"))
    .map(([code, f]: [string, any]) => ({
      code,
      label: String(f.listLabel || f.formLabel || f.filterLabel || f.title || code),
      type: f.type ?? null, multiple: !!f.isMultiple, items: f.items ?? null,
    }));
  await upsert(db, "bx_fields", fields);
  const { data: fmap } = await db.from("bx_field_map").select("*");
  const used = new Set((fmap ?? []).filter((m: any) => !m.auto && m.field_code).map((m: any) => m.field_code));
  const sorted = [...fields].sort((a, b) => a.code.localeCompare(b.code));
  for (const m of (fmap ?? []).filter((x: any) => x.auto)) {
    const rule = FIELD_RULES[m.key];
    if (!rule) continue;
    const hit = sorted.find((f) => !used.has(f.code) && rule(f.label.trim().toLowerCase()));
    if (hit) used.add(hit.code);
    if ((hit?.code ?? null) !== m.field_code) {
      await db.from("bx_field_map").update({ field_code: hit?.code ?? null }).eq("key", m.key);
      m.field_code = hit?.code ?? null;
    }
  }
  const byKey = new Map<string, any>((fmap ?? []).map((m: any) => [m.key, m]));
  for (const [alias, primary] of FIELD_ALIASES) {
    const row = byKey.get(alias);
    const source = byKey.get(primary);
    if (!row?.auto || row.field_code || !source?.field_code) continue;
    await db.from("bx_field_map").update({ field_code: source.field_code }).eq("key", alias);
  }

  // თანამშრომლები
  const users: any[] = [];
  for (let start = 0; start < 5000; start += 50) {
    const r = await bx("user.get", { start, FILTER: { USER_TYPE: "employee" } });
    for (const u of r.result ?? []) {
      users.push({ id: Number(u.ID), name: [u.NAME, u.LAST_NAME].filter(Boolean).join(" ").trim() || u.EMAIL || `#${u.ID}`, active: !!u.ACTIVE });
    }
    if (!r.next) break;
  }
  await upsert(db, "bx_users", users);
  return { stages: stages.length, fields: fields.length, users: users.length };
}

async function runSync(db: any, trigger: string, force: boolean, light = false) {
  const t0 = Date.now();
  const outOfTime = () => Date.now() - t0 > BUDGET_MS;

  // lock
  const lock = await getState(db, "lock", null);
  if (!force && lock?.until && new Date(lock.until).getTime() > Date.now()) {
    return { done: false, busy: true, message: "სინქრონიზაცია უკვე მიმდინარეობს" };
  }
  await setState(db, "lock", { until: new Date(Date.now() + BUDGET_MS + 30_000).toISOString() });

  const { data: syncSet } = await db.from("app_settings").select("value").eq("key", "sync").maybeSingle();
  const configured = syncSet?.value?.categories;
  const cats: number[] = Array.isArray(configured) && configured.length ? configured.map(Number) : [...DEFAULT_SYNC_PIPELINES];
  const since: string = syncSet?.value?.since ?? "2026-01-01";
  const sinceIso = `${since}T00:00:00+04:00`;

  let st = await getState(db, "cycle", { phase: "done" });
  const persist = await getState(db, "persist", { last_modify: null, history_cursor: 0, history_mode: "bitrix", since: null, categories: null });
  if (syncPersistNeedsReset(persist, since, cats)) {
    persist.last_modify = null;
    persist.history_cursor = 0;
    persist.since = since;
    persist.categories = cats;
    st = { phase: "done" };
  }

  let runId = st.run_id;
  const isNewCycle = st.phase === "done";
  if (isNewCycle) {
    const { data: run } = await db.from("sync_runs").insert({ trigger, phase: "meta" }).select("id").single();
    runId = run.id;
    st = { phase: "meta", run_id: runId, started_at: new Date().toISOString(), deal_cursor: 0, events_cursor: 0, events_done: false, modify_from: persist.last_modify, max_modify: persist.last_modify, pending: [], stats: { deals: 0, products: 0, history: 0 } };
  }
  st.light = syncCycleLight(st.light, isNewCycle, light);
  const save = async (status = "running", message?: string) => {
    await setState(db, "cycle", st);
    await setState(db, "persist", persist);
    await db.from("sync_runs").update({
      phase: st.phase, status, message: message ?? null, stats: st.stats,
      finished_at: status === "running" || status === "partial" ? null : new Date().toISOString(),
    }).eq("id", runId);
  };

  try {
    if (st.phase === "meta") {
      st.stats.meta = await phaseMeta(db, cats);
      st.phase = "deals";
      await save();
    }

    let ctx = await loadCtx(db);

    while (st.phase === "deals" && !st.events_done && !outOfTime()) {
      // ეტაპი 30/31 და აქტიური ჯავშანი — DATE_CREATE-ის გარეშე.
      // 2025-ის ჩარჩენილი ჯავშანი (45265, 63303–63308, 63447–63449) since-ით აღარ იკარგება.
      const filter = undatedDealListFilter(st.events_cursor ?? 0);
      const r = await bx("crm.deal.list", { order: { ID: "ASC" }, filter, select: ["*", "UF_*", "UTM_*"], start: -1 });
      const list: any[] = r.result ?? [];
      if (list.length) {
        const rows = list.map((d) => mapDeal(ctx, d));
        if (persist.history_mode === "snapshot") await snapshotHistory(db, rows);
        await upsert(db, "deals", rows);
        st.events_cursor = Number(list[list.length - 1].ID);
        // 30/31 და ჯავშანი თარიღით არ იჭრება — იგივე id DATE_MODIFY ციკლშიც მოხვდება.
        st.pending = mergePendingIds(st.pending, rows.map((row) => row.id));
        st.stats.deals += rows.length;
        for (const row of rows) if (row.date_modify && (!st.max_modify || row.date_modify > st.max_modify)) st.max_modify = row.date_modify;
      }
      if (list.length < 50) st.events_done = true;
      await save();
    }

    while (st.phase === "deals" && st.events_done && !outOfTime()) {
      const filter = bitrixDealListFilter({ cursorId: st.deal_cursor, categories: cats, sinceIso, modifyFrom: st.modify_from });
      const r = await bx("crm.deal.list", { order: { ID: "ASC" }, filter, select: ["*", "UF_*", "UTM_*"], start: -1 });
      const list: any[] = r.result ?? [];
      if (list.length) {
        const rows = list.map((d) => mapDeal(ctx, d));
        if (persist.history_mode === "snapshot") await snapshotHistory(db, rows);
        await upsert(db, "deals", rows);
        st.deal_cursor = Number(list[list.length - 1].ID);
        st.pending = mergePendingIds(st.pending, rows.map((r) => r.id));
        st.stats.deals += rows.length;
        for (const r of rows) if (r.date_modify && (!st.max_modify || r.date_modify > st.max_modify)) st.max_modify = r.date_modify;
      }
      if (list.length < 50) st.phase = "details";
      await save();
    }

    while (st.phase === "details" && !outOfTime()) {
      // ჩარჩენილ ციკლში დუბლი pending აქ იკეცება — sync_state-ის reset არ სჭირდება.
      st.pending = dedupeBy(st.pending, (id: number) => id);
      const ids: number[] = st.pending.slice(0, 500);
      if (!ids.length) { st.phase = "history"; await save(); break; }
      await loadDetails(db, ctx, ids, st.stats);
      st.pending = st.pending.slice(ids.length);
      await save();
    }

    while (st.phase === "history" && !outOfTime()) {
      if (persist.history_mode === "snapshot") { st.phase = "booked_history"; break; }
      let r: any;
      try {
        r = await bx("crm.stagehistory.list", {
          entityTypeId: 2, order: { ID: "ASC" },
          filter: bitrixStageHistoryFilter({ cursorId: persist.history_cursor, sinceIso }),
          select: HISTORY_SELECT,
        });
      } catch (e) {
        if (e instanceof BxError && /METHOD_NOT_FOUND|NOT_FOUND/i.test(e.code)) {
          persist.history_mode = "snapshot"; st.phase = "booked_history"; break;
        }
        throw e;
      }
      const items: any[] = r.result?.items ?? [];
      const rows = mapHistoryRows(items).filter((h) => cats.includes(Number(h.category_id ?? 0)));
      await upsert(db, "deal_stage_history", rows);
      st.stats.history += rows.length;
      if (items.length) persist.history_cursor = Number(items[items.length - 1].ID);
      if (items.length < 50) st.phase = "booked_history";
      await save();
    }

    while (st.phase === "booked_history" && !outOfTime()) {
      if (!Array.isArray(st.booked_ids)) {
        const { data, error } = await db.from("deals").select("id").eq("category_id", 0).in("stage_id", [...BOOKED_STAGE_IDS, DEFECTIVE_STAGE_ID]).order("id");
        if (error) throw new Error(`deals: ${error.message}`);
        st.booked_ids = (data ?? []).map((row: any) => Number(row.id));
        st.booked_index = 0;
      }
      const bookedIds: number[] = st.booked_ids;
      if (persist.history_mode === "snapshot" || st.booked_index >= bookedIds.length) {
        await refreshBookedAt(db, bookedIds);
        st.phase = "finish";
        break;
      }
      const slice = bookedIds.slice(st.booked_index, st.booked_index + 15);
      const cmds: Record<string, string> = {};
      for (const id of slice) {
        cmds[`h${id}`] = cmd("crm.stagehistory.list", {
          entityTypeId: 2, order: { ID: "ASC" },
          filter: bitrixStageHistoryFilter({ cursorId: 0, ownerId: id, sinceIso }),
          select: HISTORY_SELECT,
        });
      }
      let res: Record<string, any>;
      try {
        res = await bxBatch(cmds);
      } catch (e) {
        if (e instanceof BxError && /METHOD_NOT_FOUND|NOT_FOUND/i.test(e.code)) {
          persist.history_mode = "snapshot";
          await refreshBookedAt(db, bookedIds);
          st.phase = "finish";
          break;
        }
        throw e;
      }
      const rows = slice.flatMap((id) => mapHistoryRows(historyItems(res[`h${id}`])));
      await upsert(db, "deal_stage_history", rows);
      st.stats.history += rows.length;
      let incomplete = false;
      for (const id of slice) {
        let items = historyItems(res[`h${id}`]);
        let cursor = items.length ? Number(items[items.length - 1].ID) : 0;
        while (items.length >= 50) {
          if (outOfTime()) { incomplete = true; break; }
          const more = await bx("crm.stagehistory.list", {
            entityTypeId: 2, order: { ID: "ASC" },
            filter: bitrixStageHistoryFilter({ cursorId: cursor, ownerId: id }),
            select: HISTORY_SELECT,
          });
          items = more.result?.items ?? [];
          const extra = mapHistoryRows(items);
          await upsert(db, "deal_stage_history", extra);
          st.stats.history += extra.length;
          if (items.length) cursor = Number(items[items.length - 1].ID);
        }
        if (incomplete) break;
      }
      if (!incomplete) st.booked_index += slice.length;
      if (st.booked_index >= bookedIds.length) {
        await refreshBookedAt(db, bookedIds);
        st.phase = "finish";
      }
      await save();
    }

    if (st.phase === "finish") {
      // ტასკები (24 სთ / Follow-up) — შეცდომა მთავარ სინქრონიზაციას არ აჩერებს
      try {
        const tr = await syncTasks(db, persist, outOfTime);
        st.stats.tasks = (st.stats.tasks ?? 0) + tr.count;
        persist.tasks_error = null;
        if (!tr.done) { await save("partial", "ტასკები გაგრძელდება შემდეგ გამოძახებაზე"); await setState(db, "lock", { until: null }); return { done: false, phase: st.phase, stats: st.stats }; }
      } catch (e) {
        persist.tasks_error = safeMsg(e);
      }
      // საათობრივი გაშვება: დღიური ნაწილები (ჩარიცხვები, განვადება, ფასები, წაშლილები) მხოლოდ ღამის ციკლშია.
      if (!st.light) {
      // ჩარიცხვები (ფინანსები) — დღეში ერთხელ; შეცდომა მთავარ სინქრონიზაციას არ აჩერებს (sync_state 'payments'.error).
      const pr = await syncPayments(db, outOfTime, false);
      if (pr.count) st.stats.payments = (st.stats.payments ?? 0) + pr.count;
      if (!pr.done) { await save("partial", "ჩარიცხვები გაგრძელდება შემდეგ გამოძახებაზე"); await setState(db, "lock", { until: null }); return { done: false, phase: st.phase, stats: st.stats }; }
      // განვადების გრაფიკი (ვადაგადაცილებული პირველი ტრანშები) — იგივე წესით.
      const tr = await syncTranches(db, outOfTime, false);
      if (tr.count) st.stats.tranches = (st.stats.tranches ?? 0) + tr.count;
      if (!tr.done) { await save("partial", "განვადების გრაფიკი გაგრძელდება შემდეგ გამოძახებაზე"); await setState(db, "lock", { until: null }); return { done: false, phase: st.phase, stats: st.stats }; }
      // ფასების გადამოწმება: Bitrix-ის კატალოგი + biograpi.ge-ის ბინების სია — იგივე წესით (დღეში ერთხელ, შეცდომა არ აჩერებს).
      const pc = await syncPriceCheck(db, outOfTime, false);
      if (pc.count) st.stats.price_check = (st.stats.price_check ?? 0) + pc.count;
      if (!pc.done) { await save("partial", "ფასების გადამოწმება გაგრძელდება შემდეგ გამოძახებაზე"); await setState(db, "lock", { until: null }); return { done: false, phase: st.phase, stats: st.stats }; }
      }
      // ციკლის დაწყებამდე 15 წუთით: ციკლის დროს შეცვლილი და უკვე გავლილი ID-ები შემდეგ ციკლში ისევ მოხვდება.
      persist.last_modify = nextModifyWatermark(st.max_modify, st.started_at) ?? persist.last_modify;
      // კვირაში ერთხელ: Bitrix-ში წაშლილი გარიგებების შემოწმება (იხ. phaseReconcile).
      st.phase = !st.light && reconcileDue(persist.reconcile_at) ? "reconcile" : "done";
      if (st.phase === "reconcile") st.rc = { cursor: 0, checked: 0, candidates: [], deleted: [] };
      await save();
    }

    if (st.phase === "reconcile" && !outOfTime()) {
      // შეცდომა მთავარ სინქრონიზაციას არ აჩერებს: ამ კვირის შემოწმება მომდევნო ღამით განმეორდება.
      try {
        if (await phaseReconcile(db, st, persist, outOfTime)) st.phase = "done";
      } catch (e) {
        persist.reconcile_note = `შემოწმება შეწყდა: ${safeMsg(e)}`;
        st.phase = "done";
      }
      if (st.phase !== "done") await save();
    }

    if (st.phase === "done") {
      const archived = st.stats.archived ? ` · ${st.stats.archived} Bitrix-ში წაშლილი გარიგება დაარქივდა` : "";
      await save("done", `${st.stats.deals} გარიგება, ${st.stats.history} ისტორიის ჩანაწერი${archived}`);
      await setState(db, "lock", { until: null });
      return { done: true, stats: st.stats, history_mode: persist.history_mode };
    }
    await save("partial", "გაგრძელდება შემდეგ გამოძახებაზე");
    await setState(db, "lock", { until: null });
    return { done: false, phase: st.phase, stats: st.stats };
  } catch (e) {
    await save("error", safeMsg(e));
    await setState(db, "lock", { until: null });
    throw e;
  }
}

/**
 * Bitrix-ში წაშლილი გარიგებები → public.deals_deleted (archive_deleted_deals RPC). true = დასრულდა.
 * 1) ბაზის გარიგებები ID-ით, 2500-ობით; Bitrix-ს ეკითხება ერთი batch-ით (50 × crm.deal.list, თითოში 50 ID).
 * 2) რაც Bitrix-მა არ დააბრუნა — კანდიდატია. თუ კანდიდატი ზედმეტად ბევრია (reconcileTooMany), არაფერი არქივდება.
 * 3) თითო კანდიდატი crm.deal.get-ით მოწმდება; არქივდება მხოლოდ ის, რაზეც Bitrix „Not found“-ს ამბობს.
 * მიგრაცია (archive_deleted_deals) თუ ჯერ არ არის, შემოწმება ჩუმად გამოტოვდება და მომდევნო ღამით ისევ ცდის.
 */
async function phaseReconcile(db: any, st: any, persist: any, outOfTime: () => boolean): Promise<boolean> {
  const rc = st.rc ?? (st.rc = { cursor: 0, checked: 0, candidates: [], deleted: [] });
  if (!rc.ready) {
    const probe = await db.rpc("archive_deleted_deals", { p_ids: [] });
    if (probe.error) { persist.reconcile_note = "archive_deleted_deals ჯერ არ არის ბაზაში — შემოწმება გამოტოვდა"; return true; }
    let cats: number[] = [0];
    try {
      const r = await bx("crm.category.list", { entityTypeId: 2 });
      for (const c of r.result?.categories ?? []) if (Number.isFinite(Number(c.id))) cats.push(Number(c.id));
    } catch { /* მხოლოდ 0 — კანდიდატებს crm.deal.get მაინც ამოწმებს */ }
    rc.cats = [...new Set(cats)];
    rc.ready = true;
  }

  while (!rc.listed && !outOfTime()) {
    const { data, error } = await db.from("deals").select("id").gt("id", rc.cursor).order("id").limit(2500);
    if (error) throw new Error(`deals: ${error.message}`);
    const ids: number[] = (data ?? []).map((row: any) => Number(row.id));
    if (!ids.length) { rc.listed = true; break; }
    const parts = chunk(ids, 50);
    const cmds: Record<string, string> = {};
    parts.forEach((part, i) => { cmds[`l${i}`] = cmd("crm.deal.list", { filter: { ID: part, CATEGORY_ID: rc.cats }, select: ["ID"], start: -1 }); });
    const res = await bxBatch(cmds);
    const seen = new Set<number>();
    for (const key of Object.keys(cmds)) for (const d of res[key] ?? []) seen.add(Number(d.ID));
    for (const id of ids) if (!seen.has(id)) rc.candidates.push(id);
    rc.cursor = ids[ids.length - 1];
    rc.checked += ids.length;
    if (ids.length < 2500) rc.listed = true;
    await setState(db, "cycle", st);
  }
  if (!rc.listed) return false;

  if (reconcileTooMany(rc.candidates.length, rc.checked)) {
    persist.reconcile_note = `გაჩერდა: ${rc.candidates.length} კანდიდატი ${rc.checked}-დან — ზედმეტად ბევრია, არაფერი დაარქივდა`;
    persist.reconcile_at = new Date().toISOString();
    return true;
  }

  while (rc.candidates.length && !outOfTime()) {
    const part: number[] = rc.candidates.slice(0, 50);
    const cmds: Record<string, string> = {};
    for (const id of part) cmds[`g${id}`] = cmd("crm.deal.get", { id });
    const data = await bx("batch", { halt: 0, cmd: cmds });
    const errs = data.result?.result_error ?? {};
    for (const id of part) if (bitrixSaysNotFound(errs[`g${id}`])) rc.deleted.push(id);
    rc.candidates = rc.candidates.slice(part.length);
    await setState(db, "cycle", st);
  }
  if (rc.candidates.length) return false;

  let archived = 0;
  for (const part of chunk(rc.deleted as number[], 500)) {
    const { data, error } = await db.rpc("archive_deleted_deals", { p_ids: part });
    if (error) throw new Error(`archive_deleted_deals: ${error.message}`);
    archived += Number(data ?? 0);
  }
  st.stats.archived = archived;
  persist.reconcile_at = new Date().toISOString();
  persist.reconcile_note = `${rc.checked} შემოწმდა, ${archived} დაარქივდა`;
  return true;
}

/** გარიგებაზე მიბმული 24 სთ / Follow-up ტასკები (BP „24 სთ ტასკი და Follow-up“). საჭიროებს webhook-ზე task უფლებას. */
const TASK_KINDS: [string, string][] = [["24 სთ —", "24h"], ["Follow-up —", "followup"]];
async function syncTasks(db: any, persist: any, outOfTime: () => boolean): Promise<{ done: boolean; count: number }> {
  const from: string = persist.tasks_from ?? "2026-12-01T00:00:00+04:00";
  persist.tasks_cursor = persist.tasks_cursor ?? { kind: 0, start: 0, max: from };
  const cur = persist.tasks_cursor;
  let count = 0;
  while (cur.kind < TASK_KINDS.length) {
    if (outOfTime()) return { done: false, count };
    const [prefix, kind] = TASK_KINDS[cur.kind];
    const r = await bx("tasks.task.list", {
      order: { ID: "ASC" },
      filter: { "%TITLE": prefix, ">=CHANGED_DATE": from },
      select: ["ID", "TITLE", "STATUS", "RESPONSIBLE_ID", "CREATED_DATE", "DEADLINE", "CLOSED_DATE", "CHANGED_DATE", "UF_CRM_TASK"],
      start: cur.start,
    });
    const tasks: any[] = r.result?.tasks ?? [];
    const rows = tasks.flatMap((t) => {
      if (!String(t.title ?? "").startsWith(prefix)) return [];
      const ref = (Array.isArray(t.ufCrmTask) ? t.ufCrmTask : []).find((x: string) => /^D_\d+$/.test(x));
      if (!ref) return [];
      if (t.changedDate && t.changedDate > cur.max) cur.max = t.changedDate;
      return [{
        id: Number(t.id), deal_id: Number(ref.slice(2)), kind, title: t.title, responsible_id: Number(t.responsibleId) || null,
        status: Number(t.status) || null, created_at: dt(t.createdDate), deadline: dt(t.deadline), closed_at: dt(t.closedDate),
        changed_at: dt(t.changedDate), synced_at: new Date().toISOString(),
      }];
    });
    if (rows.length) await upsert(db, "deal_tasks", rows);
    count += rows.length;
    if (r.next) cur.start = Number(r.next);
    else { cur.kind++; cur.start = 0; }
  }
  persist.tasks_from = cur.max;
  persist.tasks_cursor = null;
  return { done: true, count };
}

/**
 * Bitrix-ის სია 19 „ჩარიცხვები“ → public.bx_payments (PAYMENTS_YEAR, სრული გადაკითხვა დღეში ერთხელ).
 * მხოლოდ კითხვა (lists.field.get / lists.element.get). კურსორი — sync_state 'payments'.
 * დასრულებისას იშლება მხოლოდ ამ წლის ის სტრიქონი, რომელიც ამ გავლაში აღარ მოვიდა (Bitrix-ში წაშლილი/სხვა თარიღზე გადატანილი).
 * შეცდომა ინახება 'payments'.error-ში და { done: true } ბრუნდება — გარიგებების სინქრონიზაცია არ ჩერდება.
 */
async function syncPayments(db: any, outOfTime: () => boolean, force: boolean): Promise<{ done: boolean; count: number; skipped?: boolean; error?: string }> {
  const ps = await getState(db, "payments", { done_at: null, cursor: null, error: null, rows: null });
  let count = 0;
  try {
    if (!ps.cursor) {
      if (!force && !paymentsDue(ps.done_at)) return { done: true, count: 0, skipped: true };
      ps.cursor = { start: 0, run_at: new Date().toISOString(), seen: 0 };
    }
    const cur = ps.cursor;
    const fields = (await bx("lists.field.get", { ...PAYMENTS_IBLOCK })).result ?? {};
    const enums: EnumLabels = {};
    for (const code of [PAYMENT_PROPS.refund, PAYMENT_PROPS.entrySource]) enums[code] = fields[code]?.DISPLAY_VALUES_FORM ?? {};
    const filter = paymentsWindowFilter(PAYMENTS_FROM_YEAR, PAYMENTS_YEAR);
    let finished = false;
    while (!finished) {
      if (outOfTime()) { await setState(db, "payments", ps); return { done: false, count }; }
      const cmds: Record<string, string> = {};
      for (let i = 0; i < 25; i++) {
        cmds[`p${i}`] = cmd("lists.element.get", { ...PAYMENTS_IBLOCK, FILTER: filter, ELEMENT_ORDER: { ID: "ASC" }, start: cur.start + i * 50 });
      }
      const res = await bxBatch(cmds);
      const rows: any[] = [];
      for (let i = 0; i < 25; i++) {
        const page: any[] = Array.isArray(res[`p${i}`]) ? res[`p${i}`] : [];
        for (const el of page) {
          const row = paymentRow(el, enums, cur.run_at);
          if (row.id && row.pay_date) rows.push(row);
        }
        if (page.length < 50) { finished = true; break; }
      }
      const unique = dedupeBy(rows, (row) => row.id);
      if (unique.length) await upsert(db, "bx_payments", unique);
      count += unique.length;
      cur.seen += unique.length;
      cur.start += 25 * 50;
      await setState(db, "payments", ps);
    }
    if (cur.seen > 0) {
      const { error } = await db.from("bx_payments").delete()
        .gte("pay_date", `${PAYMENTS_FROM_YEAR}-01-01`).lte("pay_date", `${PAYMENTS_YEAR}-12-31`)
        .lt("synced_at", cur.run_at);
      if (error) throw new Error(`bx_payments: ${error.message}`);
    }
    ps.done_at = new Date().toISOString();
    ps.rows = cur.seen;
    ps.cursor = null;
    ps.error = null;
    await setState(db, "payments", ps);
    return { done: true, count };
  } catch (e) {
    ps.error = safeMsg(e);
    ps.cursor = null;
    ps.done_at = new Date().toISOString(); // ხელახლა ცდა — მომდევნო დღეს ან ხელით (action: payments)
    await setState(db, "payments", ps);
    return { done: true, count, error: ps.error };
  }
}

/**
 * Bitrix-ის სია 18 „განვადება“ → public.bx_tranches: მხოლოდ პირველი ტრანშის ტიპები (FIRST_TRANCHE_PLAN_TYPES), ყველა თარიღი.
 * მხოლოდ კითხვა; დღეში ერთხელ; კურსორი — sync_state 'tranches'. დასრულებისას იშლება ის, რაც ამ გავლაში აღარ მოვიდა.
 * შეცდომა ინახება 'tranches'.error-ში და { done: true } ბრუნდება — სხვა სინქრონიზაცია არ ჩერდება.
 */
async function syncTranches(db: any, outOfTime: () => boolean, force: boolean): Promise<{ done: boolean; count: number; skipped?: boolean; error?: string }> {
  const ts = await getState(db, "tranches", { done_at: null, cursor: null, error: null, rows: null });
  let count = 0;
  try {
    if (!ts.cursor) {
      if (!force && !paymentsDue(ts.done_at)) return { done: true, count: 0, skipped: true };
      ts.cursor = { start: 0, run_at: new Date().toISOString(), seen: 0 };
    }
    const cur = ts.cursor;
    const filter = { PROPERTY_128: [...FIRST_TRANCHE_PLAN_TYPES] };
    let finished = false;
    while (!finished) {
      if (outOfTime()) { await setState(db, "tranches", ts); return { done: false, count }; }
      const cmds: Record<string, string> = {};
      for (let i = 0; i < 25; i++) {
        cmds[`t${i}`] = cmd("lists.element.get", { ...TRANCHES_IBLOCK, FILTER: filter, ELEMENT_ORDER: { ID: "ASC" }, start: cur.start + i * 50 });
      }
      const res = await bxBatch(cmds);
      const rows: any[] = [];
      for (let i = 0; i < 25; i++) {
        const page: any[] = Array.isArray(res[`t${i}`]) ? res[`t${i}`] : [];
        for (const el of page) {
          const row = trancheRow(el, cur.run_at);
          if (row.id) rows.push(row);
        }
        if (page.length < 50) { finished = true; break; }
      }
      const unique = dedupeBy(rows, (row) => row.id);
      if (unique.length) await upsert(db, "bx_tranches", unique);
      count += unique.length;
      cur.seen += unique.length;
      cur.start += 25 * 50;
      await setState(db, "tranches", ts);
    }
    if (cur.seen > 0) {
      const { error } = await db.from("bx_tranches").delete().lt("synced_at", cur.run_at);
      if (error) throw new Error(`bx_tranches: ${error.message}`);
    }
    ts.done_at = new Date().toISOString();
    ts.rows = cur.seen;
    ts.cursor = null;
    ts.error = null;
    await setState(db, "tranches", ts);
    return { done: true, count };
  } catch (e) {
    ts.error = safeMsg(e);
    ts.cursor = null;
    ts.done_at = new Date().toISOString();
    await setState(db, "tranches", ts);
    return { done: true, count, error: ts.error };
  }
}

/**
 * ფასების გადამოწმება: 1) Bitrix-ის პროდუქტების კატალოგი → public.bx_catalog; 2) biograpi.ge-ის საჯარო ბინების სია
 * (/api/apartment-catalogue) + სართულები/ბლოკები პროექტების გვერდებიდან → public.site_apartments.
 * მხოლოდ კითხვა (Bitrix-იც და საიტიც); დღეში ერთხელ; კურსორი — sync_state 'price_check'.
 * შეცდომა ინახება 'price_check'.error-ში და { done: true } ბრუნდება — სხვა სინქრონიზაცია არ ჩერდება.
 */
async function siteJson(url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, {
    ...init,
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "BiograpiReports/1.0 (+https://reports.biograpi.ge)" },
  });
  const t = await res.text();
  if (!res.ok) throw new Error(`biograpi.ge ${res.status}: ${url.split("?")[0]}`);
  try { return JSON.parse(t); } catch { throw new Error(`biograpi.ge: არავალიდური პასუხი ${url.split("?")[0]}`); }
}
const sitePage = (slug: string, include: string[] = []) =>
  siteJson(`${SITE_BACKEND}/pages/show?slug=${encodeURIComponent(`{${slug}}`)}`, { method: "POST", body: JSON.stringify(include.length ? { include } : {}) });

async function syncPriceCheck(db: any, outOfTime: () => boolean, force: boolean): Promise<{ done: boolean; count: number; skipped?: boolean; error?: string }> {
  const ps = await getState(db, "price_check", { done_at: null, cursor: null, error: null, rows: null });
  let count = 0;
  try {
    if (!ps.cursor) {
      if (!force && !priceCheckDue(ps.done_at)) return { done: true, count: 0, skipped: true };
      ps.cursor = { stage: "bitrix", start: 0, run_at: new Date().toISOString(), seen: 0 };
    }
    const cur = ps.cursor;
    while (cur.stage === "bitrix") {
      if (outOfTime()) { await setState(db, "price_check", ps); return { done: false, count }; }
      const cmds: Record<string, string> = {};
      for (let i = 0; i < 25; i++) cmds[`p${i}`] = cmd("crm.product.list", { order: { ID: "ASC" }, select: [...CATALOG_SELECT], start: cur.start + i * 50 });
      const res = await bxBatch(cmds);
      const rows: any[] = [];
      let finished = false;
      for (let i = 0; i < 25; i++) {
        const page: any[] = Array.isArray(res[`p${i}`]) ? res[`p${i}`] : [];
        for (const p of page) { const row = catalogRow(p, cur.run_at); if (row.id) rows.push(row); }
        if (page.length < 50) { finished = true; break; }
      }
      const unique = dedupeBy(rows, (row) => row.id);
      if (unique.length) await upsert(db, "bx_catalog", unique);
      count += unique.length;
      cur.seen += unique.length;
      cur.start += 25 * 50;
      if (finished) {
        if (cur.seen > 0) {
          const { error } = await db.from("bx_catalog").delete().lt("synced_at", cur.run_at);
          if (error) throw new Error(`bx_catalog: ${error.message}`);
        }
        cur.bitrix_rows = cur.seen;
        cur.stage = "site";
      }
      await setState(db, "price_check", ps);
    }
    if (cur.stage === "site") {
      const catalogue = await siteJson(`${SITE_ORIGIN}/api/apartment-catalogue?all=1&locale=ka`);
      const floors = new Map<number, SiteFloor>();
      const blocks = new Map<number, SiteBlock>();
      for (const p of Object.values(PRICE_PROJECTS)) {
        if (!p.slug) continue;
        const page = await sitePage(`${p.slug}/apartments`);
        const fb = pageFloorsAndBlocks(page?.data ?? page);
        for (const f of fb.floors) floors.set(f.id, f);
        for (const b of fb.blocks) blocks.set(b.id, b);
      }
      // სართული, რომელიც პროექტის გვერდზე არ არის (მაგ. მოზაიკას grid გვერდი არ აქვს): თავისუფალი ბინის საკუთარი გვერდიდან.
      const missing = (catalogue.apartments ?? []).filter((a: any) => a.status_id === 17 && a.floor_id != null && !floors.has(Number(a.floor_id)) && a.page_path);
      const seenFloor = new Set<number>();
      for (const a of missing.slice(0, 120)) {
        if (seenFloor.has(Number(a.floor_id)) || outOfTime()) continue;
        seenFloor.add(Number(a.floor_id));
        try {
          const page = await sitePage(a.page_path, ["floor", "floor.block"]);
          const fl = (page?.data ?? page)?.resource?.floor;
          if (fl?.id) {
            floors.set(Number(fl.id), { id: Number(fl.id), block_id: Number(fl.block_id), number: fl.number == null ? null : String(fl.number) });
            const bl = fl.block;
            if (bl?.id && !blocks.has(Number(bl.id))) blocks.set(Number(bl.id), { id: Number(bl.id), project_id: Number(bl.project_id), code: bl.code ?? null, name: bl.name ?? null });
          }
        } catch (_) { /* ერთი გვერდის შეცდომა სხვას არ აჩერებს */ }
      }
      const rows = dedupeBy(siteRows(catalogue, floors, blocks, cur.run_at), (row) => row.id);
      if (!rows.length) throw new Error("biograpi.ge: ბინების სია ცარიელია");
      await upsert(db, "site_apartments", rows);
      const { error } = await db.from("site_apartments").delete().lt("synced_at", cur.run_at);
      if (error) throw new Error(`site_apartments: ${error.message}`);
      count += rows.length;
      ps.rows = { bitrix: cur.bitrix_rows ?? null, site: rows.length };
    }
    ps.done_at = new Date().toISOString();
    ps.cursor = null;
    ps.error = null;
    await setState(db, "price_check", ps);
    return { done: true, count };
  } catch (e) {
    ps.error = safeMsg(e);
    ps.cursor = null;
    ps.done_at = new Date().toISOString();
    await setState(db, "price_check", ps);
    return { done: true, count, error: ps.error };
  }
}

const HISTORY_SELECT = ["ID", "TYPE_ID", "OWNER_ID", "CREATED_TIME", "CATEGORY_ID", "STAGE_SEMANTIC_ID", "STAGE_ID"];

function historyItems(payload: any): any[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.items)) return payload.items;
  return [];
}

function mapHistoryRows(items: any[]) {
  return items.filter((h) => h?.ID != null && h?.OWNER_ID != null && h?.STAGE_ID).map((h) => ({
    id: Number(h.ID), deal_id: Number(h.OWNER_ID), stage_id: h.STAGE_ID, category_id: Number(h.CATEGORY_ID ?? 0),
    type_id: Number(h.TYPE_ID), semantic: h.STAGE_SEMANTIC_ID ?? null, created_time: dt(h.CREATED_TIME), source: "bitrix",
  }));
}

/** PostgREST 1000 სტრიქონზე ჩუმად ჭრის. გვერდები range-ით მოდის. */
async function selectInPages(db: any, table: string, select: string, column: string, ids: number[], orderCol: string) {
  const out: any[] = [];
  const page = 1000;
  for (const part of chunk(ids, 25)) {
    if (!part.length) continue;
    let from = 0;
    for (;;) {
      const { data, error } = await db.from(table).select(select).in(column, part).order(orderCol).range(from, from + page - 1);
      if (error) throw new Error(`${table}: ${error.message}`);
      const rows = data ?? [];
      out.push(...rows);
      if (rows.length < page) break;
      from += page;
    }
  }
  return out;
}

/** booked_at მხოლოდ უფრო ადრეულ მნიშვნელობაზე ინაცვლებს. შიდა გადასვლა და ხელახალი შესვლა არ ანულებს. */
async function refreshBookedAt(db: any, ids: number[]) {
  const unique = [...new Set(ids.filter((id) => Number.isFinite(id)))];
  for (const part of chunk(unique, 25)) {
    if (!part.length) continue;
    const deals = await selectInPages(db, "deals", "id,category_id,booked_at,raw", "id", part, "id");
    const hist = await selectInPages(db, "deal_stage_history", "id,deal_id,stage_id,category_id,created_time", "deal_id", part, "id");
    const byDeal = new Map<number, any[]>();
    for (const row of hist ?? []) {
      const list = byDeal.get(row.deal_id) ?? [];
      list.push(row);
      byDeal.set(row.deal_id, list);
    }
    const updates: { id: number; booked_at: string }[] = [];
    for (const deal of deals ?? []) {
      if (Number(deal.category_id ?? 0) !== 0) continue;
      const next = resolveBookedAt({
        categoryId: 0,
        history: (byDeal.get(deal.id) ?? []).map((row: any) => ({
          stage_id: row.stage_id, created_time: row.created_time, category_id: row.category_id,
        })),
        existingBookedAt: deal.booked_at,
        fallbackPrimary: deal.raw?.[BITRIX_FIELDS.booked_at_primary],
        fallbackSecondary: deal.raw?.[BITRIX_FIELDS.booked_at_secondary],
      });
      if (next && next !== deal.booked_at) updates.push({ id: deal.id, booked_at: next });
    }
    if (!updates.length) continue;
    const { error: rpcError } = await db.rpc("set_booked_at_many", { p_rows: updates });
    if (rpcError) throw new Error(`set_booked_at_many: ${rpcError.message}`);
  }
}

/** history_mode = snapshot (თუ crm.stagehistory.list მიუწვდომელია): ეტაპის ცვლილებას თავად ვაფიქსირებთ. */
async function snapshotHistory(db: any, rows: any[]) {
  const { data: prev } = await db.from("deals").select("id,stage_id").in("id", rows.map((r) => r.id));
  const pm = new Map((prev ?? []).map((p: any) => [p.id, p.stage_id]));
  const hist: any[] = [];
  for (const r of rows) {
    const old = pm.get(r.id);
    if (old === undefined) hist.push({ deal_id: r.id, stage_id: r.stage_id, category_id: r.category_id, type_id: 1, created_time: r.date_create, source: "snapshot" });
    else if (old !== r.stage_id) hist.push({ deal_id: r.id, stage_id: r.stage_id, category_id: r.category_id, type_id: 2, created_time: r.date_modify, source: "snapshot" });
  }
  if (!hist.length) return;
  const base = Date.now() * 1000;
  hist.forEach((h, i) => (h.id = -(base + i)));
  await upsert(db, "deal_stage_history", hist);
}

/** ჩაწერის შემდეგ იშლება მხოლოდ ის row_id, რომელიც ამ გარიგებებზე Bitrix-ს აღარ აქვს. */
async function deleteStaleDealProducts(db: any, dealIds: number[], products: { row_id: number; deal_id: number }[]) {
  const kept = new Map<number, number[]>();
  for (const id of dealIds) kept.set(id, []);
  for (const row of products) kept.get(row.deal_id)?.push(row.row_id);
  for (const part of chunk(dealIds, 50)) {
    const rowIds: number[] = [];
    for (const id of part) rowIds.push(...(kept.get(id) ?? []));
    let query = db.from("deal_products").delete().in("deal_id", part);
    if (rowIds.length) query = query.not("row_id", "in", `(${rowIds.join(",")})`);
    const { error } = await query;
    if (error) throw new Error(`deal_products: ${error.message}`);
  }
}

async function loadDetails(db: any, ctx: Ctx, ids: number[], stats: any) {
  // პროდუქტები (ბინის მონაცემები / ფასები)
  const dealIds = dedupeBy(ids, (id) => id);
  const products: any[] = [];
  for (const part of chunk(dealIds, 50)) {
    const cmds: Record<string, string> = {};
    for (const id of part) cmds[`p${id}`] = cmd("crm.deal.productrows.get", { id });
    const res = await bxBatch(cmds);
    for (const id of part) {
      for (const p of res[`p${id}`] ?? []) {
        products.push({
          row_id: Number(p.ID), deal_id: id, product_id: p.PRODUCT_ID ? Number(p.PRODUCT_ID) : null,
          product_name: p.PRODUCT_NAME ?? null, price: num(p.PRICE), quantity: num(p.QUANTITY),
          measure: p.MEASURE_NAME ?? null, discount_sum: num(p.DISCOUNT_SUM), sum: num(p.PRICE) !== null && num(p.QUANTITY) !== null ? num(p.PRICE)! * num(p.QUANTITY)! : null,
        });
      }
    }
  }
  // ჯერ ჩაწერა. წაშლა მხოლოდ წარმატებული upsert-ის შემდეგ — ჩავარდნა პროდუქტებს ნულზე არ ტოვებს.
  const rows = dedupeBy(products, (row) => row.row_id);
  await upsert(db, "deal_products", rows);
  await deleteStaleDealProducts(db, dealIds, rows);
  stats.products = (stats.products ?? 0) + rows.length;

  // კონტაქტების სახელები + აკლებული თანამშრომლები
  const { data: dl } = await db.from("deals").select("id,contact_id,assigned_by_id").in("id", dealIds);
  const contactIds = [...new Set((dl ?? []).map((d: any) => d.contact_id).filter(Boolean))] as number[];
  const names = await fetchContacts(db, contactIds);
  const missingUsers = [...new Set((dl ?? []).map((d: any) => d.assigned_by_id).filter((x: any) => x && !ctx.users.has(x)))] as number[];
  if (missingUsers.length) {
    const cmds: Record<string, string> = {};
    missingUsers.slice(0, 50).forEach((u) => (cmds[`u${u}`] = cmd("user.get", { ID: u })));
    const res = await bxBatch(cmds);
    const rows: any[] = [];
    for (const k of Object.keys(res)) for (const u of res[k] ?? []) {
      const name = [u.NAME, u.LAST_NAME].filter(Boolean).join(" ").trim() || `#${u.ID}`;
      ctx.users.set(Number(u.ID), name);
      rows.push({ id: Number(u.ID), name, active: !!u.ACTIVE });
    }
    await upsert(db, "bx_users", rows);
  }
  const updates = (dl ?? []).map((d: any) => ({
    id: d.id,
    contact_name: d.contact_id ? names.get(d.contact_id) ?? null : null,
    assigned_name: d.assigned_by_id ? ctx.users.get(d.assigned_by_id) ?? null : null,
  }));
  // upsert მხოლოდ ამ სვეტებით — დანარჩენი სვეტები უცვლელი რჩება (merge-duplicates)
  await upsert(db, "deals", updates);
}

/** კონტაქტები: სახელი + სამსახურის ტელეფონი / Work E-mail (Cold Leads). წერს bx_contacts-ში, აბრუნებს სახელებს. */
async function fetchContacts(db: any, contactIds: number[]): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  const rows: any[] = [];
  for (const group of chunk(chunk(contactIds, 50), 40)) {
    const cmds: Record<string, string> = {};
    group.forEach((p, i) => (cmds[`c${i}`] = cmd("crm.contact.list", { filter: { ID: p }, select: ["ID", "NAME", "LAST_NAME", "PHONE", "EMAIL"], start: -1 })));
    const res = await bxBatch(cmds);
    for (const k of Object.keys(res)) for (const c of res[k] ?? []) {
      const row = contactRow(c);
      names.set(row.id, row.name ?? "");
      rows.push(row);
    }
  }
  await upsert(db, "bx_contacts", dedupeBy(rows, (r) => r.id));
  return names;
}

/** Cold Leads: 2023 წლიდან pipeline-0 გარიგებების კონტაქტების ერთჯერადი შევსება, ნაწილ-ნაწილ (from_id → next_id). */
async function backfillContacts(db: any, fromId = 0) {
  const t0 = Date.now();
  let cursor = fromId;
  let count = 0;
  while (Date.now() - t0 < BUDGET_MS) {
    const { data, error } = await db.from("deals").select("contact_id")
      .eq("category_id", 0).gte("date_create", "2022-12-31T20:00:00Z").gt("contact_id", cursor)
      .order("contact_id").limit(1000);
    if (error) throw error;
    const ids = [...new Set((data ?? []).map((d: any) => Number(d.contact_id)).filter((x: number) => x > 0))] as number[];
    if (!ids.length) return { done: true, next_id: null, count };
    await fetchContacts(db, ids);
    count += ids.length;
    cursor = ids[ids.length - 1];
  }
  return { done: false, next_id: cursor, count };
}

/** ველების შესაბამისობის შეცვლის შემდეგ — raw-დან ხელახლა გადათვლა, Bitrix-ის გარეშე.
 *  დროის ლიმიტის გამო ნაწილ-ნაწილ: აბრუნებს { done, next_id } — კლიენტი აგრძელებს from_id-ით. */
async function remapAll(db: any, fromId = 0) {
  const t0 = Date.now();
  const ctx = await loadCtx(db);
  let cursor = fromId, total = 0;
  // Free-ის CPU ლიმიტის გამო ერთ გამოძახებაში მაქსიმუმ ~1000 გარიგება
  for (let page = 0; ; page++) {
    if (page >= 10 || Date.now() - t0 > 60_000) return { ok: true, done: false, next_id: cursor, remapped: total };
    const { data, error } = await db.from("deals").select("id,raw,contact_name").gt("id", cursor).order("id").limit(100);
    if (error) throw error;
    if (!data?.length) break;
    // raw-ს ხელახლა არ ვწერთ (დიდი JSON) — მხოლოდ გამოთვლილ სვეტებს
    const rows = data.map((d: any) => {
      const { raw: _raw, synced_at: _s, ...m } = mapDeal(ctx, d.raw) as any;
      return { ...m, contact_name: d.contact_name };
    });
    for (const part of chunk(rows, 100)) await upsert(db, "deals", part);
    total += rows.length;
    cursor = data[data.length - 1].id;
    if (data.length < 100) break;
  }
  return { ok: true, done: true, remapped: total };
}

// ------------------------------------------------------------------ IT & CRM: მონაცემების ხარისხი
// ცალკე ციკლი (cron 'crm-quality', 05:00 თბილისი + გაგრძელება), მთავარ სინქრონიზაციას არ ეხება. მხოლოდ კითხულობს Bitrix-ს.
// ეტაპები: meta (ველები, ბარათის სექციები) → deals (ყველა ფანელი) → contacts → dups (დუბლიკატების ჯგუფები) → done.
const QUALITY_SALT = Deno.env.get("SYNC_SECRET") || BX_BASE;

async function qualityHash(v: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${QUALITY_SALT}\u0000${v}`));
  return Array.from(new Uint8Array(buf).slice(0, 8)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

type QualityCursor = { stage: "meta" | "deals" | "contacts" | "dups"; run_at: string; deal_max: number; deal_next: number; contact_max: number; contact_next: number; deals: number; contacts: number };

async function loadQualityFields(db: any, entity: "D" | "C"): Promise<QualityField[]> {
  const { data, error } = await db.from("crm_quality_fields").select("entity,ord,code,label,type,custom,multiple,active").eq("entity", entity);
  if (error) throw new Error(`crm_quality_fields: ${error.message}`);
  return (data ?? []) as QualityField[];
}

async function maxId(method: string): Promise<number> {
  const r = await bx(method, { select: ["ID"], order: { ID: "DESC" }, start: -1 });
  return Number(r.result?.[0]?.ID ?? 0);
}

async function qualityMeta(db: any, cur: QualityCursor) {
  const [dealDefs, contactDefs] = await Promise.all([bx("crm.deal.fields"), bx("crm.contact.fields")]);
  const fieldRows: QualityField[] = [];
  for (const [entity, defs] of [["D", dealDefs.result], ["C", contactDefs.result]] as const) {
    const existing = await loadQualityFields(db, entity);
    fieldRows.push(...qualityFields(entity, defs as Record<string, BxFieldDef>, existing));
  }
  await upsert(db, "crm_quality_fields", fieldRows.map((f) => ({ ...f, updated_at: cur.run_at })), "entity,code");
  // „სასურველი პროექტი“ და პროექტის ჩამონათვალი — დილის პროექტის დასადგენად.
  const dd = dealDefs.result as Record<string, BxFieldDef>;
  const wished = Object.entries(dd).find(([code, d]) => code.startsWith("UF_") && /სასურველი\s*პროექტ/i.test(String(d.listLabel || d.formLabel || d.title || "")))?.[0] ?? null;
  await setState(db, "crm_quality_meta", {
    project: DEAL_PROJECT_FIELD, project_items: dd[DEAL_PROJECT_FIELD]?.items ?? [],
    wished, wished_items: wished ? dd[wished]?.items ?? [] : [],
  });
  // ბარათის სექციები (common scope). შეცდომა რეპორტს არ აჩერებს — სექციების ჩანართი იტყვის.
  const custom = (e: "D" | "C") => fieldRows.filter((f) => f.entity === e && f.custom && f.active).map((f) => f.code);
  const sections: any[] = [];
  const errors: string[] = [];
  for (const [layout, method, params, entity] of [
    ["D0", "crm.deal.details.configuration.get", { scope: "C", extras: { dealCategoryId: 0 } }, "D"],
    ["D3", "crm.deal.details.configuration.get", { scope: "C", extras: { dealCategoryId: 3 } }, "D"],
    ["C", "crm.contact.details.configuration.get", { scope: "C" }, "C"],
  ] as const) {
    try {
      const r = await bx(method, params as Record<string, unknown>);
      sections.push(...cardSections(layout, r.result, custom(entity)));
    } catch (e) { errors.push(`${layout}: ${safeMsg(e)}`); }
  }
  if (sections.length) {
    const { error } = await db.from("crm_quality_sections").delete().neq("layout", "");
    if (error) throw new Error(`crm_quality_sections: ${error.message}`);
    await upsert(db, "crm_quality_sections", dedupeBy(sections, (s) => `${s.layout}|${s.code}`), "layout,code");
  }
  cur.deal_max = await maxId("crm.deal.list");
  cur.contact_max = await maxId("crm.contact.list");
  cur.deal_next = 1;
  cur.contact_next = 1;
  return errors;
}

async function qualityDeals(db: any, cur: QualityCursor, outOfTime: () => boolean, save: () => Promise<void>): Promise<boolean> {
  let batches = 0;
  const fields = (await loadQualityFields(db, "D")).filter((f) => f.active);
  const meta = await getState(db, "crm_quality_meta", {});
  while (cur.deal_next <= cur.deal_max) {
    if (outOfTime() || batches >= QUALITY_BATCHES_PER_CALL) return false;
    batches++;
    const cmds: Record<string, string> = {};
    for (let i = 0; i < QUALITY_BATCH; i++) {
      const a = cur.deal_next + i * QUALITY_ID_STEP;
      if (a > cur.deal_max) break;
      cmds[`d${i}`] = cmd("crm.deal.list", { order: { ID: "ASC" }, filter: { ">=ID": a, "<ID": a + QUALITY_ID_STEP }, select: ["*", "UF_*"], start: -1 });
    }
    const res = await bxBatch(cmds);
    const rows: any[] = [];
    for (const page of Object.values(res)) {
      for (const d of (Array.isArray(page) ? page : []) as any[]) {
        const id = Number(d.ID);
        if (!id) continue;
        rows.push({
          id, category_id: d.CATEGORY_ID == null ? null : Number(d.CATEGORY_ID), d: qualityDay(d.DATE_CREATE),
          project: dealProject(enumTexts(d[meta.project ?? DEAL_PROJECT_FIELD], meta.project_items), meta.wished ? enumTexts(d[meta.wished], meta.wished_items) : []),
          assigned: d.ASSIGNED_BY_ID ? Number(d.ASSIGNED_BY_ID) : null, contact_id: d.CONTACT_ID ? Number(d.CONTACT_ID) : null,
          filled: filledOrds(d, fields), run_at: cur.run_at,
        });
      }
    }
    if (rows.length) await upsert(db, "crm_quality_deals", dedupeBy(rows, (r) => r.id));
    cur.deals += rows.length;
    cur.deal_next += QUALITY_BATCH * QUALITY_ID_STEP;
    // ყოველი batch-ის შემდეგ: თუ ფუნქცია შუაში შეწყდება, შემდეგი გამოძახება აქედან გააგრძელებს.
    await save();
  }
  return true;
}

async function qualityContacts(db: any, cur: QualityCursor, outOfTime: () => boolean, save: () => Promise<void>): Promise<boolean> {
  let batches = 0;
  const fields = (await loadQualityFields(db, "C")).filter((f) => f.active);
  while (cur.contact_next <= cur.contact_max) {
    if (outOfTime() || batches >= QUALITY_BATCHES_PER_CALL) return false;
    batches++;
    const cmds: Record<string, string> = {};
    for (let i = 0; i < QUALITY_BATCH; i++) {
      const a = cur.contact_next + i * QUALITY_ID_STEP;
      if (a > cur.contact_max) break;
      cmds[`c${i}`] = cmd("crm.contact.list", { order: { ID: "ASC" }, filter: { ">=ID": a, "<ID": a + QUALITY_ID_STEP }, select: ["*", "UF_*", "PHONE", "EMAIL"], start: -1 });
    }
    const res = await bxBatch(cmds);
    const rows: any[] = [];
    for (const page of Object.values(res)) {
      for (const c of (Array.isArray(page) ? page : []) as any[]) {
        const id = Number(c.ID);
        if (!id) continue;
        const phones = [...new Set(((c.PHONE ?? []) as any[]).map((p) => normPhone(p?.VALUE)).filter((x): x is string => !!x))];
        const emails = [...new Set(((c.EMAIL ?? []) as any[]).map((p) => normEmail(p?.VALUE)).filter((x): x is string => !!x))];
        const pn = normPersonalNo(c[CONTACT_PERSONAL_NO]);
        const name = nameKey(c.NAME, c.SECOND_NAME, c.LAST_NAME);
        rows.push({
          id, d: qualityDay(c.DATE_CREATE), assigned: c.ASSIGNED_BY_ID ? Number(c.ASSIGNED_BY_ID) : null, filled: filledOrds(c, fields),
          pn_h: pn ? await qualityHash(`pn:${pn}`) : null,
          phone_h: await Promise.all(phones.map((p) => qualityHash(`ph:${p}`))),
          email_h: await Promise.all(emails.map((e) => qualityHash(`em:${e}`))),
          name_h: name ? await qualityHash(`nm:${name}`) : null,
          run_at: cur.run_at,
        });
      }
    }
    if (rows.length) await upsert(db, "crm_quality_contacts", dedupeBy(rows, (r) => r.id));
    cur.contacts += rows.length;
    cur.contact_next += QUALITY_BATCH * QUALITY_ID_STEP;
    await save();
  }
  return true;
}

async function qualityDups(db: any, cur: QualityCursor) {
  // ამ გაშვებაში აღარნანახი ჩანაწერები (Bitrix-ში წაშლილი) იშლება — მხოლოდ თუ რამე ნამდვილად წავიკითხეთ.
  if (cur.deals > 0) {
    const { error } = await db.from("crm_quality_deals").delete().lt("run_at", cur.run_at);
    if (error) throw new Error(`crm_quality_deals: ${error.message}`);
  }
  if (cur.contacts > 0) {
    const { error } = await db.from("crm_quality_contacts").delete().lt("run_at", cur.run_at);
    if (error) throw new Error(`crm_quality_contacts: ${error.message}`);
  }
  const { data, error } = await db.rpc("crm_quality_dup_input");
  if (error) throw new Error(`crm_quality_dup_input: ${error.message}`);
  const input = ((data ?? []) as any[]).map((r) => ({ id: Number(r[0]), pn: r[1] ?? null, phones: r[2] ?? [], emails: r[3] ?? [], name: r[4] ?? null }));
  const { groups, suspects } = findDuplicates(input);
  const out: [number, number | null, number, boolean][] = [];
  for (const [id, g] of groups) out.push([id, g.group, g.how, false]);
  for (const id of suspects) out.push([id, null, 0, true]);
  const { error: e2 } = await db.rpc("crm_quality_set_dups", { p_rows: out });
  if (e2) throw new Error(`crm_quality_set_dups: ${e2.message}`);
  return { groups: new Set([...groups.values()].map((g) => g.group)).size, members: groups.size, suspects: suspects.size };
}

async function syncCrmQuality(db: any, outOfTime: () => boolean, force: boolean): Promise<{ done: boolean; stage?: string; skipped?: boolean; error?: string; progress?: unknown }> {
  // ორი პარალელური გამოძახება (cron + ღილაკი) ერთსა და იმავე კურსორს არ უნდა აწვალებდეს.
  const lock = await getState(db, "crm_quality_lock", { until: null });
  if (lock.until && Date.parse(lock.until) > Date.now()) return { done: false, stage: "busy" };
  await setState(db, "crm_quality_lock", { until: new Date(Date.now() + 45_000).toISOString() });
  try { return await syncCrmQualityStep(db, outOfTime, force); } finally { await setState(db, "crm_quality_lock", { until: null }); }
}

async function syncCrmQualityStep(db: any, outOfTime: () => boolean, force: boolean): Promise<{ done: boolean; stage?: string; skipped?: boolean; error?: string; progress?: unknown }> {
  const qs = await getState(db, "crm_quality", { done_at: null, cursor: null, error: null, counts: null, notes: null });
  try {
    if (!qs.cursor) {
      if (!force && !isDueQuality(qs.done_at)) return { done: true, skipped: true };
      qs.cursor = { stage: "meta", run_at: new Date().toISOString(), deal_max: 0, deal_next: 1, contact_max: 0, contact_next: 1, deals: 0, contacts: 0 } satisfies QualityCursor;
      qs.started_at = qs.cursor.run_at;
      qs.notes = null;
    }
    const cur = qs.cursor as QualityCursor;
    const progress = () => ({ stage: cur.stage, deals: cur.deals, contacts: cur.contacts, deal_next: cur.deal_next, deal_max: cur.deal_max, contact_next: cur.contact_next, contact_max: cur.contact_max });
    const save = async () => { await setState(db, "crm_quality", qs); };
    const pause = async () => { await save(); return { done: false, stage: cur.stage, progress: progress() }; };
    if (cur.stage === "meta") {
      const notes = await qualityMeta(db, cur);
      qs.notes = notes.length ? notes : null;
      cur.stage = "deals";
      await setState(db, "crm_quality", qs);
    }
    if (cur.stage === "deals") {
      if (!(await qualityDeals(db, cur, outOfTime, save))) return await pause();
      cur.stage = "contacts";
      await setState(db, "crm_quality", qs);
    }
    if (cur.stage === "contacts") {
      if (!(await qualityContacts(db, cur, outOfTime, save))) return await pause();
      cur.stage = "dups";
      // დუბლიკატების ეტაპი ახალ გამოძახებაზე იწყება, სრული დროით.
      return await pause();
    }
    if (cur.stage === "dups") {
      const d = await qualityDups(db, cur);
      qs.counts = { deals: cur.deals, contacts: cur.contacts, dup_groups: d.groups, dup_members: d.members, suspects: d.suspects };
    }
    qs.done_at = new Date().toISOString();
    qs.cursor = null;
    qs.error = null;
    qs.fails = 0;
    await setState(db, "crm_quality", qs);
    return { done: true, progress: qs.counts };
  } catch (e) {
    // შეცდომისას კურსორი რჩება: შემდეგი გამოძახება იმავე ადგილიდან გააგრძელებს. სამჯერ ზედიზედ — ციკლი წყდება.
    qs.error = safeMsg(e);
    qs.fails = (qs.fails ?? 0) + 1;
    if (qs.fails >= 3) { qs.cursor = null; qs.fails = 0; qs.done_at = new Date().toISOString(); }
    await setState(db, "crm_quality", qs);
    return { done: !qs.cursor, error: qs.error };
  }
}

// ------------------------------------------------------------------ IT & CRM: ბროკერების მიკუთვნების აუდიტი
// ცალკე ციკლი (cron 'broker-audit', 06:30 თბილისი + გაგრძელება). მთავარ სინქრონიზაციას არ ეხება. მხოლოდ კითხულობს Bitrix-ს:
// meta (ველების settings → სიების ID) → lists (ორივე სიის ელემენტები) → deals (ბროკერზე მიბმული ან ბროკერული წყაროს
// დილები, ყველა წელი და ფანელი) → contacts (მათი კონტაქტების შექმნის დრო და წყარო) → history (იმავე კონტაქტების
// ყველა დილი: ჰქონდა თუ არა ბროკერამდე სხვა დილი) → done (ძველი სტრიქონები იშლება).
type BrokerList = { kind: BrokerKind; IBLOCK_TYPE_ID: string; IBLOCK_ID: number };
type BrokerCursor = {
  stage: "meta" | "lists" | "deals" | "contacts" | "history"; run_at: string; lists: BrokerList[]; li: number; start: number;
  q: number; last: number; ids: number[]; next: number; elements: number; deals: number; contacts: number; history: number;
};
const BROKER_DEAL_FILTERS: Record<string, unknown>[] = [
  { [`>${BROKER_FIELDS.dealCompany}`]: 0 },
  { [`>${BROKER_FIELDS.dealBroker}`]: 0 },
  { "@SOURCE_ID": [...BROKER_SOURCE_IDS] },
];

async function brokerMeta(db: any, cur: BrokerCursor) {
  const dealDefs = (await bx("crm.deal.fields")).result ?? {};
  const lists: BrokerList[] = [];
  const seen = new Set<number>();
  for (const [kind, code] of [["company", BROKER_FIELDS.dealCompany], ["broker", BROKER_FIELDS.dealBroker]] as const) {
    const ib = iblockOf(dealDefs[code]);
    if (ib && !seen.has(ib.IBLOCK_ID)) { seen.add(ib.IBLOCK_ID); lists.push({ kind, ...ib }); }
  }
  if (!lists.length) throw new Error("ბროკერების სიები ვერ მოიძებნა (დილის ველების settings)");
  const fields: Record<string, unknown> = {};
  for (const l of lists) {
    const r = (await bx("lists.field.get", { IBLOCK_TYPE_ID: l.IBLOCK_TYPE_ID, IBLOCK_ID: l.IBLOCK_ID })).result ?? {};
    fields[String(l.IBLOCK_ID)] = Object.fromEntries(Object.entries(r as Record<string, any>).map(([c, d]) => [c, { name: d?.NAME, type: d?.TYPE, role: roleOf(String(d?.NAME ?? "")) }]));
  }
  await setState(db, "broker_audit_meta", { lists, run_at: cur.run_at, fields });
  cur.lists = lists;
  cur.li = 0;
  cur.start = 0;
}

async function brokerLists(db: any, cur: BrokerCursor, outOfTime: () => boolean): Promise<boolean> {
  while (cur.li < cur.lists.length) {
    const l = cur.lists[cur.li];
    const defs = ((await bx("lists.field.get", { IBLOCK_TYPE_ID: l.IBLOCK_TYPE_ID, IBLOCK_ID: l.IBLOCK_ID })).result ?? {}) as Record<string, ListFieldDef>;
    let finished = false;
    while (!finished) {
      if (outOfTime()) return false;
      const cmds: Record<string, string> = {};
      for (let i = 0; i < 25; i++) {
        cmds[`e${i}`] = cmd("lists.element.get", { IBLOCK_TYPE_ID: l.IBLOCK_TYPE_ID, IBLOCK_ID: l.IBLOCK_ID, ELEMENT_ORDER: { ID: "ASC" }, start: cur.start + i * 50 });
      }
      const res = await bxBatch(cmds);
      const rows: any[] = [];
      for (let i = 0; i < 25; i++) {
        const page: any[] = Array.isArray(res[`e${i}`]) ? res[`e${i}`] : [];
        for (const el of page) {
          const { taxDigits, ...row } = brokerElementRow(el, defs, l.kind, l.IBLOCK_ID, cur.run_at);
          if (!row.id) continue;
          row.id_h = taxDigits ? await qualityHash(`bt:${taxDigits}`) : null;
          rows.push(row);
        }
        if (page.length < 50) { finished = true; break; }
      }
      if (rows.length) await upsert(db, "broker_elements", dedupeBy(rows, (r) => r.id), "id");
      cur.elements += rows.length;
      cur.start += 25 * 50;
    }
    cur.li++;
    cur.start = 0;
  }
  return true;
}

/** ბროკერული დილები: სამი ფილტრი თანმიმდევრობით, ID-ის კურსორით (start: -1, სწრაფი რეჟიმი). */
async function brokerDeals(db: any, cur: BrokerCursor, outOfTime: () => boolean, save: () => Promise<void>): Promise<boolean> {
  const contactIds = new Set<number>(cur.ids);
  while (cur.q < BROKER_DEAL_FILTERS.length) {
    if (outOfTime()) { cur.ids = [...contactIds]; return false; }
    const res = await bx("crm.deal.list", { order: { ID: "ASC" }, filter: { ...BROKER_DEAL_FILTERS[cur.q], ">ID": cur.last }, select: BROKER_DEAL_SELECT, start: -1 });
    const page: any[] = Array.isArray(res.result) ? res.result : [];
    // ფილტრი რომ Bitrix-მა უგულებელყოს, ზედმეტი დილი მაინც არ ჩაიწერება.
    const rows = page.map((d) => brokerDealRow(d, cur.run_at)).filter((r) => r.id && (r.company_el || r.broker_el || (r.source_id && (BROKER_SOURCE_IDS as readonly string[]).includes(r.source_id))));
    if (rows.length) await upsert(db, "broker_deals", dedupeBy(rows, (r) => r.id), "id");
    for (const r of rows) if (r.contact_id) contactIds.add(r.contact_id);
    cur.deals += rows.length;
    if (page.length < 50) { cur.q++; cur.last = 0; } else { cur.last = Number(page[page.length - 1].ID); }
    cur.ids = [...contactIds];
    await save();
  }
  cur.ids = [...contactIds].sort((a, b) => a - b);
  return true;
}

async function brokerContacts(db: any, cur: BrokerCursor, outOfTime: () => boolean, save: () => Promise<void>): Promise<boolean> {
  while (cur.next < cur.ids.length) {
    if (outOfTime()) return false;
    const part = cur.ids.slice(cur.next, cur.next + 25 * 50);
    const groups = chunk(part, 50);
    const cmds: Record<string, string> = {};
    groups.forEach((g, i) => { cmds[`c${i}`] = cmd("crm.contact.list", { filter: { "@ID": g }, select: BROKER_CONTACT_SELECT, start: -1 }); });
    const res = await bxBatch(cmds);
    const rows: any[] = [];
    for (let i = 0; i < groups.length; i++) {
      for (const c of (Array.isArray(res[`c${i}`]) ? res[`c${i}`] : []) as any[]) {
        const row = brokerContactRow(c, cur.run_at);
        if (row.id) rows.push(row);
      }
    }
    if (rows.length) await upsert(db, "broker_contacts", dedupeBy(rows, (r) => r.id), "id");
    cur.contacts += rows.length;
    cur.next += part.length;
    await save();
  }
  return true;
}

/** იმავე კონტაქტების ყველა დილი (ID, თარიღი, წყარო, ბროკერი) — „ბროკერამდე სხვა დილი“ ნიშნისთვის. */
async function brokerHistory(db: any, cur: BrokerCursor, outOfTime: () => boolean, save: () => Promise<void>): Promise<boolean> {
  while (cur.next < cur.ids.length) {
    if (outOfTime()) return false;
    const group = cur.ids.slice(cur.next, cur.next + 50);
    const rows: any[] = [];
    let last = 0;
    for (;;) {
      const res = await bx("crm.deal.list", { order: { ID: "ASC" }, filter: { "@CONTACT_ID": group, ">ID": last }, select: BROKER_HISTORY_SELECT, start: -1 });
      const page: any[] = Array.isArray(res.result) ? res.result : [];
      for (const d of page) { const r = brokerHistoryRow(d, cur.run_at); if (r.id && r.contact_id) rows.push(r); }
      if (page.length < 50) break;
      last = Number(page[page.length - 1].ID);
    }
    if (rows.length) await upsert(db, "broker_contact_deals", dedupeBy(rows, (r) => r.id), "id");
    cur.history += rows.length;
    cur.next += group.length;
    await save();
  }
  return true;
}

async function syncBrokerAudit(db: any, outOfTime: () => boolean, force: boolean): Promise<{ done: boolean; stage?: string; skipped?: boolean; error?: string; progress?: unknown }> {
  const lock = await getState(db, "broker_audit_lock", { until: null });
  if (lock.until && Date.parse(lock.until) > Date.now()) return { done: false, stage: "busy" };
  await setState(db, "broker_audit_lock", { until: new Date(Date.now() + 45_000).toISOString() });
  try { return await syncBrokerAuditStep(db, outOfTime, force); } finally { await setState(db, "broker_audit_lock", { until: null }); }
}

async function syncBrokerAuditStep(db: any, outOfTime: () => boolean, force: boolean): Promise<{ done: boolean; stage?: string; skipped?: boolean; error?: string; progress?: unknown }> {
  const bs = await getState(db, "broker_audit", { done_at: null, cursor: null, error: null, counts: null });
  try {
    if (!bs.cursor) {
      if (!force && !brokerDue(bs.done_at)) return { done: true, skipped: true };
      bs.cursor = { stage: "meta", run_at: new Date().toISOString(), lists: [], li: 0, start: 0, q: 0, last: 0, ids: [], next: 0, elements: 0, deals: 0, contacts: 0, history: 0 } satisfies BrokerCursor;
      bs.started_at = bs.cursor.run_at;
    }
    const cur = bs.cursor as BrokerCursor;
    const save = async () => { await setState(db, "broker_audit", bs); };
    const pause = async () => {
      await save();
      return { done: false, stage: cur.stage, progress: { elements: cur.elements, deals: cur.deals, contacts: cur.contacts, history: cur.history, next: cur.next, of: cur.ids.length } };
    };
    if (cur.stage === "meta") { await brokerMeta(db, cur); cur.stage = "lists"; await save(); }
    if (cur.stage === "lists") {
      if (!(await brokerLists(db, cur, outOfTime))) return await pause();
      cur.stage = "deals"; cur.q = 0; cur.last = 0; cur.ids = []; await save();
    }
    if (cur.stage === "deals") {
      if (!(await brokerDeals(db, cur, outOfTime, save))) return await pause();
      cur.stage = "contacts"; cur.next = 0; await save();
    }
    if (cur.stage === "contacts") {
      if (!(await brokerContacts(db, cur, outOfTime, save))) return await pause();
      cur.stage = "history"; cur.next = 0; await save();
    }
    if (cur.stage === "history") {
      if (!(await brokerHistory(db, cur, outOfTime, save))) return await pause();
    }
    for (const t of ["broker_elements", "broker_deals", "broker_contacts", "broker_contact_deals"]) {
      const { error } = await db.from(t).delete().lt("run_at", cur.run_at);
      if (error) throw new Error(`${t}: ${error.message}`);
    }
    bs.counts = { elements: cur.elements, deals: cur.deals, contacts: cur.contacts, contact_ids: cur.ids.length, history: cur.history, lists: cur.lists.map((l) => ({ kind: l.kind, iblock: l.IBLOCK_ID })) };
    bs.done_at = new Date().toISOString();
    bs.cursor = null;
    bs.error = null;
    bs.fails = 0;
    await save();
    return { done: true, progress: bs.counts };
  } catch (e) {
    bs.error = safeMsg(e);
    bs.fails = (bs.fails ?? 0) + 1;
    if (bs.fails >= 3) { bs.cursor = null; bs.fails = 0; bs.done_at = new Date().toISOString(); }
    await setState(db, "broker_audit", bs);
    return { done: !bs.cursor, error: bs.error };
  }
}
