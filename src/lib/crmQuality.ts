// IT & CRM → „CRM მონაცემების ხარისხი“. RPC crm_quality_report აგრეგატებს აბრუნებს (ფილტრი სერვერზე),
// აქ ითვლება % და წინასწარი გადაწყვეტილება — იგივე წესით, რაც დამტკიცებულ ნიმუშ-დაშბორდში (18.12.2026).
import { QUALITY_PROJECT_LABEL } from "../../supabase/functions/_shared/crmQuality";

export { QUALITY_PROJECT_LABEL };
export const CRM_QUALITY_REPORT_KEY = "crm_data_quality";

export const QUALITY_PROJECT_OPTIONS: [string, string][] = [
  "SAKENI", "MATIANI", "HISNI", "CHANTAN", "GARDANI", "MOZAIKA", "DAIRA", "BARE", "LIBRETTO", "MULTI", "OTHER", "NONE",
].map((k) => [k, QUALITY_PROJECT_LABEL[k] ?? k]);

export type QualityFilters = { project: string; manager: string; year: string; month: string; from: string; to: string };
export const EMPTY_QUALITY_FILTERS: QualityFilters = { project: "", manager: "", year: "", month: "", from: "", to: "" };

export type QualityStatus = { done_at?: string | null; started_at?: string | null; error?: string | null; running?: boolean; stage?: string | null; counts?: Record<string, number> | null; notes?: string[] | null };
export type QualityPayload = {
  status: QualityStatus | null;
  fields: { entity: "D" | "C"; ord: number; code: string; label: string; type: string; custom: boolean }[];
  sections: { layout: string; so: number; section: string; fo: number; code: string }[];
  users: { id: number; name: string; active: boolean }[];
  totals: { deals: number; sales: number; after: number; contacts: number };
  dealFill: Map<number, { s: number; a: number; n: number }>;
  contactFill: Map<number, number>;
  dup: Record<string, number>;
  trend: { month: string; contacts: number; dups: number }[];
};

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const arr = (v: unknown): unknown[][] => (Array.isArray(v) ? v.filter(Array.isArray) as unknown[][] : []);

export function parseQualityPayload(data: unknown): QualityPayload {
  const o = (data ?? {}) as Record<string, any>;
  const t = o.totals ?? {};
  return {
    status: o.status ?? null,
    fields: arr(o.fields).map((r) => ({ entity: r[0] === "C" ? "C" : "D", ord: n(r[1]), code: String(r[2] ?? ""), label: String(r[3] ?? r[2] ?? ""), type: String(r[4] ?? ""), custom: !!r[5] })),
    sections: arr(o.sections).map((r) => ({ layout: String(r[0]), so: n(r[1]), section: String(r[2] ?? ""), fo: n(r[3]), code: String(r[4] ?? "") })),
    users: arr(o.users).map((r) => ({ id: n(r[0]), name: String(r[1] ?? r[0]), active: r[2] !== false })),
    totals: { deals: n(t.deals), sales: n(t.sales), after: n(t.after), contacts: n(t.contacts) },
    dealFill: new Map(arr(o.deal_fill).map((r) => [n(r[0]), { s: n(r[1]), a: n(r[2]), n: n(r[3]) }])),
    contactFill: new Map(arr(o.contact_fill).map((r) => [n(r[0]), n(r[1])])),
    dup: Object.fromEntries(Object.entries(o.dup ?? {}).map(([k, v]) => [k, n(v)])),
    trend: arr(o.trend).map((r) => ({ month: String(r[0]), contacts: n(r[1]), dups: n(r[2]) })),
  };
}

/** ფილტრები → RPC პარამეტრები. */
/** წელი/თვე და დღიდან/დღემდე ერთმანეთს გამორიცხავს: ერთის არჩევა მეორეს ასუფთავებს (ორივე ერთად ცარიელ შედეგს იძლეოდა). */
export function setQualityFilter(f: QualityFilters, k: keyof QualityFilters, v: string): QualityFilters {
  const next = { ...f, [k]: v };
  if (v && (k === "year" || k === "month")) { next.from = ""; next.to = ""; }
  if (v && (k === "from" || k === "to")) { next.year = ""; next.month = ""; }
  return next;
}

export function qualityRpcArgs(f: QualityFilters) {
  const int = (v: string) => (v && /^\d+$/.test(v) ? Number(v) : null);
  const day = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  return { p_project: f.project || null, p_manager: int(f.manager), p_year: int(f.year), p_month: int(f.month), p_from: day(f.from), p_to: day(f.to) };
}

export type Decision = "უქმდება" | "კანდიდატი" | "რჩება" | "სისტემური" | "არ დათვლილა";
export const DECISION_ORDER: Record<Decision, number> = { "უქმდება": 0, "კანდიდატი": 1, "რჩება": 2, "არ დათვლილა": 3, "სისტემური": 4 };

export type FieldStat = {
  key: string; entity: "D" | "C"; entityLabel: string; code: string; label: string; type: string; custom: boolean;
  filledAll: number | null; filledContact: number | null; pctSales: number | null; pctAfter: number | null; pctContact: number | null;
  best: number | null; decision: Decision; flag: string;
};

export const pctOf = (count: number, total: number) => (total ? Math.min(100, Math.round((1000 * count) / total) / 10) : null);

export function decide(custom: boolean, best: number | null): Decision {
  if (!custom) return "სისტემური";
  if (best === null) return "არ დათვლილა";
  if (best < 50) return "უქმდება";
  if (best < 90) return "კანდიდატი";
  return "რჩება";
}

const JUNK_NAME = /წასაშლელ|test|----|wasaSleli|^\d+$|^UF_CRM/i;

/** ველების შევსება და გადაწყვეტილება. დილზე ბედს წყვეტს ის ფანელი (Sales / After Sale), სადაც ველი მეტადაა შევსებული. */
export function fieldStats(p: QualityPayload): FieldStat[] {
  const { sales, after, contacts } = p.totals;
  return p.fields.map((f) => {
    const isD = f.entity === "D";
    const df = isD ? p.dealFill.get(f.ord) ?? { s: 0, a: 0, n: 0 } : null;
    const cf = isD ? 0 : p.contactFill.get(f.ord) ?? 0;
    const ps = df ? pctOf(df.s, sales) : null;
    const pa = df ? pctOf(df.a, after) : null;
    const pc = isD ? null : pctOf(cf, contacts);
    const best = isD ? (ps === null && pa === null ? null : Math.max(ps ?? 0, pa ?? 0)) : pc;
    const decision = decide(f.custom, best);
    let flag = JUNK_NAME.test(f.label) ? "სახელი მიუთითებს, რომ ზედმეტია" : "";
    if (f.custom && best === 0) flag = flag ? `${flag}; 0%` : "საერთოდ ცარიელია";
    return {
      key: `${f.entity}:${f.code}`, entity: f.entity, entityLabel: isD ? "დილი" : "კონტაქტი", code: f.code, label: f.label, type: f.type, custom: f.custom,
      filledAll: df ? df.n : null, filledContact: isD ? null : cf, pctSales: ps, pctAfter: pa, pctContact: pc, best, decision, flag,
    };
  });
}

export function qualityKpi(stats: FieldStat[]) {
  const c = stats.filter((r) => r.custom);
  return {
    custom: c.length,
    cancel: c.filter((r) => r.decision === "უქმდება").length,
    zero: c.filter((r) => r.best === 0).length,
    candidate: c.filter((r) => r.decision === "კანდიდატი").length,
    keep: c.filter((r) => r.decision === "რჩება").length,
  };
}

export type Band = { group: string; lt50: number; mid: number; ge90: number };
export function qualityBands(stats: FieldStat[]): Band[] {
  const c = stats.filter((r) => r.custom);
  const band = (vals: (number | null)[]) => {
    const v = vals.filter((x): x is number => x !== null);
    return { lt50: v.filter((x) => x < 50).length, mid: v.filter((x) => x >= 50 && x < 90).length, ge90: v.filter((x) => x >= 90).length };
  };
  const D = c.filter((r) => r.entity === "D"), C = c.filter((r) => r.entity === "C");
  return [
    { group: "დილი · Sales", ...band(D.map((r) => r.pctSales)) },
    { group: "დილი · After Sale", ...band(D.map((r) => r.pctAfter)) },
    { group: "კონტაქტი", ...band(C.map((r) => r.pctContact)) },
  ];
}

export type SectionField = { layout: string; so: number; section: string; fo: number; code: string; label: string; pct: number | null; counted: boolean };
export type SectionStat = { layout: string; so: number; section: string; fields: number; low: number; avg: number | null };

/** ბარათის სექციები: D0 Sales ბარათი Sales-ის %-ით, D3 After Sale ბარათი After Sale-ის %-ით, C კონტაქტი. */
export function sectionFields(p: QualityPayload, stats: FieldStat[]): SectionField[] {
  const fs = new Map(stats.map((r) => [r.key, r]));
  return p.sections.map((m) => {
    const f = fs.get(`${m.layout === "C" ? "C" : "D"}:${m.code}`);
    const pct = !f ? null : m.layout === "D0" ? f.pctSales : m.layout === "D3" ? f.pctAfter : f.pctContact;
    return { ...m, label: f ? f.label : m.code, pct, counted: !!f };
  });
}

export function sectionStats(fields: SectionField[]): SectionStat[] {
  const g = new Map<string, { layout: string; so: number; section: string; fields: number; sum: number; low: number }>();
  for (const r of fields) {
    const k = `${r.layout}|${r.section}`;
    const o = g.get(k) ?? { layout: r.layout, so: r.so, section: r.section, fields: 0, sum: 0, low: 0 };
    if (r.pct !== null) { o.fields += 1; o.sum += r.pct; if (r.pct < 50) o.low += 1; }
    g.set(k, o);
  }
  return [...g.values()]
    .map((o) => ({ layout: o.layout, so: o.so, section: o.section, fields: o.fields, low: o.low, avg: o.fields ? Math.round((10 * o.sum) / o.fields) / 10 : null }))
    .sort((a, b) => (a.layout < b.layout ? -1 : a.layout > b.layout ? 1 : a.so - b.so));
}

export function dupShare(dup: Record<string, number>) {
  const extra = (dup.dup_records ?? 0) - (dup.dup_groups ?? 0);
  const total = dup.contacts ?? 0;
  return { extra, extraPct: total ? Math.round((1000 * extra) / total) / 10 : 0 };
}

export const fmtInt = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : Math.round(v).toLocaleString("en-US").replace(/,/g, " "));
export const fmtPct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${(Math.round(v * 10) / 10).toString().replace(".", ",")}%`);
export const bandTone = (v: number | null) => (v === null ? "none" : v < 50 ? "bad" : v < 90 ? "warn" : "ok");

export const FIELD_HEADERS = ["ობიექტი", "ველი", "კოდი", "ტიპი", "Sales %", "After Sale %", "კონტაქტი %", "გადაწყვეტილება", "შენიშვნა"];
export function fieldRowsForExport(rows: FieldStat[]): (string | number | null)[][] {
  return [FIELD_HEADERS, ...rows.map((r) => [r.entityLabel, r.label, r.code, r.type, r.pctSales, r.pctAfter, r.pctContact, r.decision, r.flag])];
}

export function sortFieldRows(rows: FieldStat[]): FieldStat[] {
  return rows.slice().sort((a, b) => DECISION_ORDER[a.decision] - DECISION_ORDER[b.decision] || (a.best ?? -1) - (b.best ?? -1) || a.label.localeCompare(b.label, "ka"));
}

/** სადემონსტრაციო რეჟიმი — გამოგონილი რიცხვები. */
export function demoQualityPayload(): unknown {
  const fields: unknown[] = [];
  const dealFill: unknown[] = [];
  const contactFill: unknown[] = [];
  for (let i = 0; i < 30; i++) {
    fields.push(["D", i, i < 6 ? ["ID", "TITLE", "STAGE_ID", "DATE_CREATE", "ASSIGNED_BY_ID", "CONTACT_ID"][i] : `UF_CRM_DEMO${i}`, i < 6 ? ["ID", "სახელი", "ეტაპი", "შექმნის თარიღი", "პასუხისმგებელი", "კონტაქტი"][i] : `სადემო ველი ${i}`, i % 5 ? "string" : "enumeration", i >= 6]);
    dealFill.push([i, Math.round(800 * ((i * 37) % 100) / 100), Math.round(200 * ((i * 53) % 100) / 100), 1000]);
  }
  for (let i = 0; i < 12; i++) {
    fields.push(["C", i, i < 4 ? ["ID", "NAME", "PHONE", "EMAIL"][i] : `UF_CRM_DEMOC${i}`, i < 4 ? ["ID", "სახელი", "ტელეფონი", "ელფოსტა"][i] : `კონტაქტის ველი ${i}`, "string", i >= 4]);
    contactFill.push([i, Math.round(3000 * ((i * 29) % 100) / 100)]);
  }
  const sections = [["D0", 0, "ძირითადი", 0, "TITLE"], ["D0", 0, "ძირითადი", 1, "UF_CRM_DEMO6"], ["D0", 1, "ბინა", 0, "UF_CRM_DEMO7"], ["D0", 99, "კარტაზე არ ჩანს", 0, "UF_CRM_DEMO9"],
    ["D3", 0, "ხელშეკრულება", 0, "UF_CRM_DEMO8"], ["C", 0, "კონტაქტი", 0, "NAME"], ["C", 0, "კონტაქტი", 1, "UF_CRM_DEMOC5"]];
  return {
    status: { done_at: new Date().toISOString(), counts: { deals: 1200, contacts: 3000 } },
    fields, sections, users: [[1, "მენეჯერი ა", true], [2, "მენეჯერი ბ", true]],
    totals: { deals: 1200, sales: 800, after: 200, contacts: 3000 }, deal_fill: dealFill, contact_fill: contactFill,
    dup: { contacts: 3000, dup_records: 240, dup_groups: 110, asc: 300, asc_dup: 18, suspects: 41, by_pn: 12, by_phone: 96, by_email: 20, size1: 4, size2: 92, size3: 11, size4: 2, size5: 1 },
    trend: [["2026-09", 300, 14], ["2026-10", 320, 19], ["2026-11", 280, 11], ["2026-12", 150, 6]],
  };
}
