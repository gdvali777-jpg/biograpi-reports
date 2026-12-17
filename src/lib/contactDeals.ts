import { normalizeProject } from "./brand";
import { fmtDate, localDay } from "./format";
import { displayChannelLabel, safeBitrixPortal } from "./domain";
import { sourceKey } from "./sourceFilter";

/** RP-42 „კონტაქტის გარიგებები“ — RPC contact_deals_report(p_from, p_to)-ის ტიპები და სუფთა ლოგიკა. */

/** ნაგულისხმევი ტრიგერ-ეტაპები (app_settings 'contact_deals'.trigger_stage_ids). UI კითხულობს meta.trigger_stage_ids-ს. */
export const TRIGGER_STAGE_IDS = ["UC_C7O4PK", "27"] as const;
/** „გაფორმდა სხვა ბინა“ — დროშა მხოლოდ ამ ეტაპზეა მიბმული. */
export const FLAG_STAGE_ID = "UC_C7O4PK";
/** ნაჩვენები ეტაპები: ტრიგერები + ეს სია (მიგრაციის shown სიის ტოლი). */
export const SHOWN_STAGE_IDS = ["NEW", "UC_UP3XBX", "UC_71FU45", "UC_5MVO1H", "UC_CJOUU6", "UC_VBOXJO", "UC_JZUOYF", "UC_TDFF5K", "UC_41XZPE", "WON"] as const;
/** ფაქტობრივად გაფორმებული = კონტაქტის რომელიმე მილსადენი-0 გარიგების მიმდინარე ეტაპი ამ სიიდანაა. */
export const CONTRACTED_STAGE_IDS = ["UC_JZUOYF", "UC_TDFF5K", "UC_41XZPE", "WON"] as const;

export const FLAG_LABEL = "შესამოწმებელი";
export const FLAG_HINT = "აქვს „გაფორმდა სხვა ბინა“, ხელშეკრულება ვერ მოიძებნა";
export const SUBTITLE = "თვე — ტრიგერ-ეტაპზე გადასვლის თარიღით";
export const FALLBACK_MARK = "(შექმნის თარიღი)";
export const EMPTY_PERIOD = "ამ პერიოდში ტრიგერ-კონტაქტი არ არის";
export const EMPTY_FLAGGED = "შესამოწმებელი კონტაქტი არ არის";

export type ContactDeal = {
  deal_id: number;
  stage_id: string;
  stage_name: string;
  is_trigger: boolean;
  project_raw: string | null;
  block: string | null;
  floor: string | null;
  apartment_no: string | null;
  price_usd: number | null;
  manager: string | null;
  /** 17.12.2026-დან; ძველ პასუხში შეიძლება არ იყოს. */
  source?: string | null;
  info_channel?: string | null;
  channel?: string | null;
  stage_at: string | null;
  stage_at_is_fallback: boolean;
};

export type ContactRow = {
  contact_id: number;
  contact_name: string | null;
  deal_count: number;
  trigger_stages: string[];
  has_contracted: boolean;
  flagged: boolean;
  last_trigger_at: string | null;
  deals: ContactDeal[];
};

export type ContactDealsMeta = {
  can_view_pii: boolean;
  from: string | null;
  to: string | null;
  basis: string;
  total_contacts: number;
  truncated: boolean;
  cap: number;
  trigger_stage_ids: string[];
  fallback_trigger_deals: number;
  generated_at: string | null;
};

export type ContactDealsReport = { meta: ContactDealsMeta; contacts: ContactRow[] };

const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
};
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** RPC-ის jsonb → ტიპიზებული ობიექტი. უცნობ ველებს აგდებს (მაგ. შემთხვევით დამატებულ PII-ს). */
export function parseContactDealsReport(raw: unknown): ContactDealsReport {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const m = (obj.meta && typeof obj.meta === "object" ? obj.meta : {}) as Record<string, any>;
  const pii = m.can_view_pii === true;
  const meta: ContactDealsMeta = {
    can_view_pii: pii,
    from: str(m.from),
    to: str(m.to),
    basis: str(m.basis) ?? "stage_entered_at",
    total_contacts: num(m.total_contacts) ?? 0,
    truncated: m.truncated === true,
    cap: num(m.cap) ?? 3000,
    trigger_stage_ids: Array.isArray(m.trigger_stage_ids) && m.trigger_stage_ids.length ? m.trigger_stage_ids.map(String) : [...TRIGGER_STAGE_IDS],
    fallback_trigger_deals: num(m.fallback_trigger_deals) ?? 0,
    generated_at: str(m.generated_at),
  };
  const contacts: ContactRow[] = (Array.isArray(obj.contacts) ? obj.contacts : []).map((c: Record<string, any>) => {
    const deals: ContactDeal[] = (Array.isArray(c.deals) ? c.deals : []).map((d: Record<string, any>) => ({
      deal_id: Number(d.deal_id),
      stage_id: String(d.stage_id ?? ""),
      stage_name: str(d.stage_name) ?? "",
      is_trigger: d.is_trigger === true,
      project_raw: str(d.project_raw),
      block: str(d.block),
      floor: str(d.floor),
      apartment_no: str(d.apartment_no),
      price_usd: num(d.price_usd),
      manager: str(d.manager),
      stage_at: str(d.stage_at),
      stage_at_is_fallback: d.stage_at_is_fallback === true,
    }));
    return {
      contact_id: Number(c.contact_id),
      // სახელი მხოლოდ მაშინ, როცა სერვერმა PII დაადასტურა.
      contact_name: pii ? str(c.contact_name) : null,
      deal_count: num(c.deal_count) ?? deals.length,
      trigger_stages: Array.isArray(c.trigger_stages) ? c.trigger_stages.map(String) : [],
      has_contracted: c.has_contracted === true,
      flagged: c.flagged === true,
      last_trigger_at: str(c.last_trigger_at),
      deals: sortDealsNewestFirst(deals),
    };
  });
  return { meta, contacts };
}

/** სახელი PII-ით, სხვა შემთხვევაში ზუსტად „კონტაქტი #12345“. */
export function contactLabel(contact: Pick<ContactRow, "contact_id" | "contact_name">, pii: boolean): string {
  return pii && contact.contact_name ? contact.contact_name : `კონტაქტი #${contact.contact_id}`;
}

/** ეტაპის თარიღით ახლიდან ძველისკენ; თანაბარზე — დიდი ID ზემოთ (იგივე, რაც RPC-ში). */
export function sortDealsNewestFirst(deals: ContactDeal[]): ContactDeal[] {
  return [...deals].sort((a, b) => {
    const x = a.stage_at ? Date.parse(a.stage_at) : -Infinity;
    const y = b.stage_at ? Date.parse(b.stage_at) : -Infinity;
    if (x !== y) return y - x;
    return b.deal_id - a.deal_id;
  });
}

/** თბილისის დღე ISO დროიდან. */
export function tbilisiDayOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? localDay(ms) : null;
}

export function inWindow(iso: string | null | undefined, from: string, to: string): boolean {
  const day = tbilisiDayOf(iso);
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

/**
 * ამ პერიოდის ტრიგერი. RPC კონტაქტის ყველა ტრიგერ-გარიგებას აბრუნებს (კონტექსტი),
 * მათ შორის stage_at-ით ფანჯრის გარეთ. ნიშანი „ტრიგერი“ მხოლოდ თბილისის დღეზე [from, to]-შია.
 * ცარიელი საზღვარი ღიაა (მთელი პერიოდი).
 */
export function isPeriodTrigger(d: Pick<ContactDeal, "is_trigger" | "stage_at">, from = "", to = ""): boolean {
  return d.is_trigger && inWindow(d.stage_at, from, to);
}

/** კონტაქტის ის ტრიგერ-გარიგებები, რომლებიც არჩეულ პერიოდში მოხვდა (კონტაქტი ამის გამოა ანგარიშში). */
export function windowTriggerDeals(contact: ContactRow, from: string, to: string): ContactDeal[] {
  const triggers = contact.deals.filter((d) => d.is_trigger);
  const inside = triggers.filter((d) => inWindow(d.stage_at, from, to));
  return inside.length ? inside : triggers;
}

export function projectOf(deal: Pick<ContactDeal, "project_raw">, aliases: Record<string, string> = {}): string {
  return normalizeProject(deal.project_raw, aliases);
}

export type ContactFilters = {
  project: string;
  manager: string;
  /** ტრიგერ-ეტაპის ID ან "" (ყველა). მოქმედებს მხოლოდ ტრიგერ-ეტაპზე. */
  stage: string;
  flaggedOnly: boolean;
};

export const NO_FILTERS: ContactFilters = { project: "", manager: "", stage: "", flaggedOnly: false };

/** აქტიური ფილტრების რაოდენობა „ფილტრები (N)“ ღილაკისთვის. */
export function activeFilterCount(f: ContactFilters, periodChanged = false): number {
  return [f.project, f.manager, f.stage].filter(Boolean).length + (f.flaggedOnly ? 1 : 0) + (periodChanged ? 1 : 0);
}

/**
 * პროექტი / მენეჯერი / ეტაპი ფასდება კონტაქტის ტრიგერ-გარიგებებზე (პერიოდში მოხვედრილზე).
 * ერთი და იგივე ტრიგერ-გარიგება უნდა აკმაყოფილებდეს სამივეს. flaggedOnly ცალკეა (KPI-ს არ ცვლის).
 */
export function filterContacts(
  contacts: ContactRow[],
  f: ContactFilters,
  opts: { from?: string; to?: string; aliases?: Record<string, string>; applyFlag?: boolean } = {},
): ContactRow[] {
  const { from = "", to = "", aliases = {}, applyFlag = true } = opts;
  return contacts.filter((c) => {
    if (applyFlag && f.flaggedOnly && !c.flagged) return false;
    if (!f.project && !f.manager && !f.stage) return true;
    return windowTriggerDeals(c, from, to).some((d) =>
      (!f.project || projectOf(d, aliases) === f.project)
      && (!f.manager || (d.manager ?? "") === f.manager)
      && (!f.stage || d.stage_id === f.stage));
  });
}

export type ContactKpis = {
  contacts: number;
  contracted: number;
  contractedPct: number | null;
  flagged: number;
  flaggedPct: number | null;
};

export function contactKpis(contacts: ContactRow[]): ContactKpis {
  const n = contacts.length;
  const contracted = contacts.filter((c) => c.has_contracted).length;
  const flagged = contacts.filter((c) => c.flagged).length;
  return {
    contacts: n,
    contracted,
    contractedPct: n ? contracted / n : null,
    flagged,
    flaggedPct: n ? flagged / n : null,
  };
}

/** ფილტრის ვარიანტები ტრიგერ-გარიგებებიდან. ეტაპის სახელი bx_stages-დან მოდის (RPC), კოდი არასდროს ჩანს. */
export function filterOptions(contacts: ContactRow[], meta: Pick<ContactDealsMeta, "trigger_stage_ids">, aliases: Record<string, string> = {}, from = "", to = "") {
  const projects = new Set<string>();
  const managers = new Set<string>();
  const stageNames = new Map<string, string>();
  for (const c of contacts) {
    for (const d of windowTriggerDeals(c, from, to)) {
      projects.add(projectOf(d, aliases));
      if (d.manager) managers.add(d.manager);
    }
    for (const d of windowTriggerDeals(c, from, to)) if (d.stage_name && !stageNames.has(d.stage_id)) stageNames.set(d.stage_id, d.stage_name);
  }
  const sortKa = (a: string, b: string) => a.localeCompare(b, "ka");
  return {
    projects: [...projects].sort(sortKa),
    managers: [...managers].sort(sortKa),
    stages: meta.trigger_stage_ids.filter((id) => stageNames.has(id)).map((id) => ({ id, name: stageNames.get(id)! })),
  };
}

/** ტრიგერ-ეტაპების სახელები კონტაქტზე (ბეჯებისთვის), კოდის გარეშე. ფანჯრის გარეშე — ყველა ტრიგერი. */
export function triggerStageNames(contact: ContactRow, from = "", to = ""): string[] {
  const out: string[] = [];
  for (const d of contact.deals) {
    if (!isPeriodTrigger(d, from, to) || !d.stage_name || out.includes(d.stage_name)) continue;
    out.push(d.stage_name);
  }
  return out;
}

/** ბოლო ტრიგერის დრო მხოლოდ არჩეულ ფანჯარაში. RPC-ის last_trigger_at შეიძლება ფანჯრის გარეთ იყოს. */
export function periodLastTriggerAt(contact: ContactRow, from = "", to = ""): string | null {
  let best: string | null = null;
  let bestMs = -Infinity;
  for (const d of contact.deals) {
    if (!isPeriodTrigger(d, from, to) || !d.stage_at) continue;
    const ms = Date.parse(d.stage_at);
    if (Number.isFinite(ms) && ms >= bestMs) { bestMs = ms; best = d.stage_at; }
  }
  return best;
}

const DASH = "—";
/** „ბლ. A / სართ. 5 / № 12“, ცარიელი ნაწილი „—“; სამივე ცარიელი — უბრალოდ „—“. */
export function unitText(d: Pick<ContactDeal, "block" | "floor" | "apartment_no">): string {
  if (!d.block && !d.floor && !d.apartment_no) return DASH;
  return `ბლ. ${d.block ?? DASH} / სართ. ${d.floor ?? DASH} / № ${d.apartment_no ?? DASH}`;
}

export function stageDateText(d: Pick<ContactDeal, "stage_at" | "stage_at_is_fallback">): string {
  const day = fmtDate(d.stage_at);
  return d.stage_at_is_fallback ? `${day} ${FALLBACK_MARK}` : day;
}

export function fallbackNote(count: number): string | null {
  if (!count) return null;
  return `${count} გარიგებას ეტაპის ისტორია არ აქვს — ამ გარიგებებზე გამოყენებულია შექმნის თარიღი`;
}

export function capNotice(meta: Pick<ContactDealsMeta, "truncated" | "cap">): string | null {
  return meta.truncated ? `ნაჩვენებია პირველი ${meta.cap} კონტაქტი — შეავიწროვეთ პერიოდი` : null;
}

/** ეტაპის პილის ფერი ჯგუფის მიხედვით. ტრიგერი ნეიტრალურია (წითელი მხოლოდ შეცდომისთვის). */
export function stagePillClass(stageId: string, triggerIds: readonly string[] = TRIGGER_STAGE_IDS): string {
  if (triggerIds.includes(stageId)) return "g-other";
  if ((CONTRACTED_STAGE_IDS as readonly string[]).includes(stageId)) return "g-contracted";
  if (stageId === "UC_71FU45") return "g-active";
  if (stageId === "UC_5MVO1H" || stageId === "UC_CJOUU6" || stageId === "UC_VBOXJO") return "g-booked";
  return "g-lead";
}

export function bitrixDealUrl(portal: string, dealId: number): string {
  return `${safeBitrixPortal(portal)}/crm/deal/details/${dealId}/`;
}

/** ბრტყელი CSV: ერთი სტრიქონი = კონტაქტი × გარიგება. სახელი მხოლოდ PII-ით, სხვაგან „კონტაქტი #ID“. */
/** წყაროს ლეიბლი — იგივე წესი, რაც გაყიდვების რეპორტებში (ცარიელი → „მითითებული არ არის“-ის ტოლი). */
export function dealSourceLabel(d: Pick<ContactDeal, "source">): string {
  return sourceKey(d.source);
}

/** „რა არხით გაიგო ინფორმაცია“ — info_channel, fallback channel (displayChannelLabel). */
export function dealChannelLabel(d: Pick<ContactDeal, "info_channel" | "channel">): string {
  return displayChannelLabel(d.info_channel ?? null, d.channel ?? null);
}

export function contactDealsCsv(
  contacts: ContactRow[],
  pii: boolean,
  aliases: Record<string, string> = {},
  window: { from?: string; to?: string } = {},
): (string | number | null)[][] {
  const yes = (b: boolean) => (b ? "კი" : "არა");
  const from = window.from ?? "";
  const to = window.to ?? "";
  const rows: (string | number | null)[][] = [[
    "კონტაქტის ID", "კონტაქტი", "შესამოწმებელი", "ფაქტობრივად გაფორმებული", "გარიგების ID", "ეტაპი", "ტრიგერი",
    "პროექტი", "ბლოკი", "სართული", "ბინის №", "ფასი (USD)", "მენეჯერი", "წყარო", "რა არხით გაიგო ინფორმაცია", "ეტაპის თარიღი", "თარიღის წყარო",
  ]];
  for (const c of contacts) {
    const label = contactLabel(c, pii);
    for (const d of c.deals) {
      rows.push([
        c.contact_id, label, yes(c.flagged), yes(c.has_contracted), d.deal_id, d.stage_name, yes(isPeriodTrigger(d, from, to)),
        projectOf(d, aliases), d.block ?? "", d.floor ?? "", d.apartment_no ?? "", d.price_usd ?? "", d.manager ?? "",
        dealSourceLabel(d), dealChannelLabel(d), tbilisiDayOf(d.stage_at) ?? "", d.stage_at_is_fallback ? "შექმნის თარიღი" : "ეტაპის ისტორია",
      ]);
    }
  }
  return rows;
}
