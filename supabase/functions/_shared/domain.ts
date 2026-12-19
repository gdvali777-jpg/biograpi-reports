// წმინდა წესები Bitrix-ის ეტაპების, გარიგების ტიპისა და წვდომისთვის.
// იგივე ფაილს იყენებს bitrix-sync, admin-users და ფრონტის ტესტები — ლოგიკა ერთ ადგილზეა.

export const DEFAULT_SYNC_PIPELINES = [0, 3, 4] as const;

/** დაცული სუპერ ადმინის ელ-ფოსტა. შედარება რეგისტრს და კიდეებს არ უყურებს. */
export const SUPER_ADMIN_EMAIL = "g.dvali@biograpi.ge";

export type StageGroup = "lead" | "active" | "booked" | "contracted" | "lost" | "waitlist" | "cancel" | "change" | "aftersale" | "other";
export type DealKind = "sale" | "cancel" | "change" | "other";
export type AppRole = "super_admin" | "executive" | "department_head" | "viewer";

export const MODULE_KEYS = ["sales", "marketing", "finance", "operations", "itcrm", "admin"] as const;
export const REPORT_KEYS = [
  "overview",
  "sales_report",
  "cancellations_report",
  "apartment_changes_report",
  "funnel",
  "lead_cycle",
  "deals",
  "booking_sla",
  "digital_sales",
  "marketing_analytics",
  "marketing_client360",
  "contact_deals",
  "cold_leads",
  "finance_payments",
  "finance_overdue_tranches",
  "crm_data_quality",
  "apartment_check",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];
export type ReportKey = (typeof REPORT_KEYS)[number];

/** ოთხი აქტიური ხელშეკრულების ეტაპი — გაყიდვების Excel-ის ჭრილი. */
export const ACTIVE_CONTRACT_STAGES = [
  "დასრულება",
  "გადამოწმებული/პირველი ტრანში",
  "გადასამოწმებელი ხელშეკრულება",
  "დახარვეზებული ხელშეკრულება",
] as const;

export const ROLE_LABEL: Record<string, string> = {
  super_admin: "სუპერ ადმინი",
  executive: "აღმასრულებელი",
  department_head: "დეპარტამენტის ხელმძღვანელი",
  viewer: "დამკვირვებელი",
  admin: "სუპერ ადმინი",
  user: "დამკვირვებელი",
};

export const REPORT_LABEL: Record<ReportKey, string> = {
  overview: "მიმოხილვა",
  sales_report: "გაყიდვების რეპორტი",
  cancellations_report: "გაუქმების რეპორტი",
  apartment_changes_report: "ბინის ცვლილების რეპორტი",
  funnel: "ძაბრი",
  lead_cycle: "ლიდის / ციკლის დრო",
  deals: "გარიგებები",
  booking_sla: "ჯავშანი და 7-დღიანი SLA",
  digital_sales: "დიჯიტალ გაყიდვები",
  marketing_analytics: "მარკეტინგის ანალიტიკა",
  marketing_client360: "Client 360 View",
  contact_deals: "კონტაქტის გარიგებები",
  cold_leads: "Cold Leads",
  finance_payments: "ჩარიცხვები: დილი დანიშნულებაში",
  finance_overdue_tranches: "ვადაგადაცილებული პირველი ტრანშები",
  crm_data_quality: "CRM მონაცემების ხარისხი",
  apartment_check: "ბინები: Bitrix24 ↔ საიტი",
};

export const MODULE_LABEL: Record<ModuleKey, string> = {
  sales: "გაყიდვები",
  marketing: "მარკეტინგი",
  finance: "ფინანსები",
  operations: "ოპერაციები",
  itcrm: "IT & CRM",
  admin: "ადმინისტრირება",
};

/** რეპორტი რომელ მოდულში ჩანს. `digital_sales` და `marketing_analytics` მარკეტინგშია. */
export const REPORT_MODULE: Record<ReportKey, ModuleKey> = {
  overview: "sales",
  sales_report: "sales",
  cancellations_report: "sales",
  apartment_changes_report: "sales",
  funnel: "sales",
  lead_cycle: "sales",
  deals: "sales",
  booking_sla: "sales",
  digital_sales: "marketing",
  marketing_analytics: "marketing",
  marketing_client360: "marketing",
  contact_deals: "sales",
  cold_leads: "sales",
  finance_payments: "finance",
  finance_overdue_tranches: "finance",
  crm_data_quality: "itcrm",
  apartment_check: "itcrm",
};

const CONTRACT_NAME = /დასრულება|გადასამოწმებელი ხელშეკრულება|დახარვეზებული|პირველი ტრანში/;

/** გაყიდვების მილსადენი. KPI მხოლოდ აქედან ითვლება — After Sale (3) იგივე მოვლენებს იმეორებს. */
export const SALES_PIPELINE = 0;
/** ხელშეკრულების გაუქმება Pipeline 0-ში. */
export const CANCEL_STAGE_ID = "30";
/** ბინის ცვლილება Pipeline 0-ში. */
export const CHANGE_STAGE_ID = "31";

/** დადასტურებული Bitrix24 ველები (crm.biograpi.ge). auto-map ამ კოდებს არ გადაფარავს. */
export const BITRIX_FIELDS = {
  project: "UF_CRM_1695822282629",
  floor: "UF_CRM_1657706704459",
  apartment_no: "UF_CRM_1657706778710",
  area: "UF_CRM_1657706595971",
  contract_date: "UF_CRM_1667309488937",
  contract_cancel_date: "UF_CRM_1719995175781",
  change_date: "UF_CRM_1727089544092",
  changed_deal_id: "UF_CRM_1722262745",
  product_type: "UF_CRM_1684836296095",
  cancel_type: "UF_CRM_1676377856021",
  cancel_penalty: "UF_CRM_1739965423056",
  cancel_commission: "UF_CRM_1676361478076",
  channel: "UF_CRM_1684838976302",
  reservation_deadline: "UF_CRM_1677133854484",
  booked_at_primary: "UF_CRM_1763463082411",
  booked_at_secondary: "UF_CRM_1689172429932",
} as const;

/** UF_CRM_1684836296095: 420 ბინა, 421 კომერციული, 422 პარკინგი, 423 საოფისე, 612 პენტჰაუსი. */
export const PRODUCT_TYPE_LABEL: Record<string, string> = {
  "420": "ბინა",
  "421": "კომერციული",
  "422": "პარკინგი",
  "423": "საოფისე",
  "612": "პენტჰაუსი",
};

export function productTypeLabel(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "—";
  return PRODUCT_TYPE_LABEL[raw] ?? raw;
}

/** „რა არხით გაიგო“ — იგივე enumeration, რასაც `channel` იყენებს. ახალი მნიშვნელობა `bx_fields.items`-იდან იკითხება. */
export const INFO_CHANNEL_CODE = BITRIX_FIELDS.channel;

/** ცარიელი არხი ფანელში, ცხრილში და CSV-ში. */
export const EMPTY_CHANNEL_LABEL = "(არ არის შევსებული)";

type EnumPair = { id: string; label: string };

function enumText(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function enumRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** `crm.deal.fields` items: `[{ID,VALUE}]` ან ობიექტი `{ "424": "FB" }`. */
export function enumPairs(items: unknown): EnumPair[] {
  const pairs: EnumPair[] = [];
  const push = (id: unknown, label: unknown) => {
    const key = enumText(id);
    const value = enumText(label);
    if (!key || !value) return;
    pairs.push({ id: key, label: value });
  };
  if (Array.isArray(items)) {
    for (const item of items) {
      const rec = enumRecord(item);
      if (!rec) continue;
      push(rec.ID ?? rec.id, rec.VALUE ?? rec.value);
    }
    return pairs;
  }
  const rec = enumRecord(items);
  if (!rec) return pairs;
  for (const [key, item] of Object.entries(rec)) {
    if (typeof item === "string" || typeof item === "number") {
      push(key, item);
      continue;
    }
    const child = enumRecord(item);
    if (!child) continue;
    push(child.ID ?? child.id ?? key, child.VALUE ?? child.value);
  }
  return pairs;
}

function lookupEnumToken(token: string, pairs: EnumPair[]): string {
  const trimmed = token.trim();
  if (!trimmed) return "";
  const asLabel = pairs.find((pair) => pair.label === trimmed);
  if (asLabel) return asLabel.label;
  const asId = pairs.find((pair) => pair.id === trimmed);
  if (asId) return asId.label;
  return trimmed;
}

function enumTokens(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value.flatMap((item) => enumTokens(item));
  const rec = enumRecord(value);
  if (rec) {
    const id = rec.ID ?? rec.id;
    if (typeof id === "string" || typeof id === "number") return enumTokens(id);
    const label = rec.VALUE ?? rec.value;
    if (typeof label === "string" || typeof label === "number") return enumTokens(label);
    return [];
  }
  const text = enumText(value);
  if (!text) return [];
  if (text.startsWith("[") && text.endsWith("]")) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.flatMap((item) => enumTokens(item));
    } catch {
      // დაზიანებული JSON რჩება ნედლი ტექსტი — სინქი არ ჩერდება.
    }
  }
  return [text];
}

/**
 * Bitrix enumeration ID → ლეიბლი `bx_fields.items`-ით.
 * ცარიელი → null. უცნობი ID → მოჭრილი ნედლი მნიშვნელობა. უკვე ლეიბლი → უცვლელი.
 * მასივი და JSON-მასივის სტრიქონი იშლება და იწერება მძიმით.
 */
export function resolveEnumLabel(value: unknown, items: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  if (Array.isArray(value) && value.length === 0) return null;
  const labels = enumTokens(value).map((token) => lookupEnumToken(token, enumPairs(items))).filter((label) => label !== "");
  return labels.length ? labels.join(", ") : null;
}

/** enumeration ტიპი, ან items უკვე ჩატვირთულია — ID ლეიბლად ითარგმნება კოდში ჩაწერილი სიის გარეშე. */
export function isEnumerationField(field: { type?: string | null; items?: unknown } | null | undefined): boolean {
  if (!field) return false;
  if (field.type === "enumeration") return true;
  if (Array.isArray(field.items)) return field.items.length > 0;
  return !!field.items && typeof field.items === "object";
}

/** მხოლოდ ციფრები — Bitrix enumeration ID (`984`, `610`). რეალური ლეიბლი (`FB`, ქართული, `Website Chat…`) ასეთი არ არის. */
export function isRawEnumId(value: string): boolean {
  return /^\d+$/.test(value);
}

/**
 * ეკრანზე და CSV-ში ჩანს ლეიბლი, არა `UF_CRM_1684838976302`-ის ID.
 * `info_channel` ჯერ კიდევ ID-ია, `channel` კი უკვე ლეიბლი — ლეიბლი იმარჯვებს.
 * ორივე ცარიელია → `(არ არის შევსებული)`. ლეიბლის გარეშე დარჩენილი უცნობი ID რჩება ნედლი ტექსტი.
 */
export function displayChannelLabel(infoChannel: unknown, channel?: unknown): string {
  const primary = enumText(infoChannel);
  const fallback = enumText(channel);
  const label = [primary, fallback].find((value) => value !== "" && !isRawEnumId(value));
  if (label) return label;
  if (primary) return primary;
  if (fallback) return fallback;
  return EMPTY_CHANNEL_LABEL;
}

/** "19,765.90" → 19765.9. მძიმე ათასის გამყოფიც არის და ათწილადიც. */
export function parseBitrixNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let s = String(Array.isArray(value) ? value[0] : value).split("|")[0].replace(/\s/g, "");
  if (!s) return null;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (s.includes(",") && !s.includes(".")) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Excel-ის ფასი = OPPORTUNITY (amount), USD. */
export function excelPrice(deal: { amount?: number | null; price?: number | null; total_price?: number | null; apt?: { total: number | null } | null }): number | null {
  const ordered = [deal.amount, deal.price, deal.apt?.total, deal.total_price];
  for (const value of ordered) {
    if (value !== null && value !== undefined && Number.isFinite(value) && value !== 0) return value;
  }
  for (const value of ordered) {
    if (value !== null && value !== undefined && Number.isFinite(value)) return value;
  }
  return null;
}

/** „93774,“ → „93774“. ცარიელი მნიშვნელობა ცვლილების ბმული არ არის. */
export function normalizeChangedDealId(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const match = String(value).match(/\d+/);
  if (!match) return null;
  return match[0];
}

/**
 * ეტაპის ჯგუფი.
 * KPI-ის წყარო მხოლოდ Pipeline 0-ის ზუსტი ეტაპებია: 30 = გაუქმება, 31 = ბინის ცვლილება.
 * C3:* (After Sale) ინფორმაციულია — C3:WON გაყიდვაში არ შედის. მილსადენი 4 ძველი 2023 წლის ნარჩენია.
 */
export function classifyStageGroup(
  stageId: string | null | undefined,
  stageName: string | null | undefined,
  semantics: string | null | undefined,
  categoryId?: number | null,
): StageGroup {
  const id = (stageId ?? "").trim();
  const name = (stageName ?? "").trim();
  const cat = categoryId ?? null;
  if (id === CHANGE_STAGE_ID) return "change";
  if (id === CANCEL_STAGE_ID) return "cancel";
  if (id.startsWith("C3:")) return "aftersale";
  if (cat === 3 || cat === 4) return "other";
  if (/მომლოდინე/.test(name)) return "waitlist";
  if (semantics === "F" || /(^|:)LOSE$/.test(id) || /^trash$/i.test(name)) return "lost";
  if (semantics === "S" || CONTRACT_NAME.test(name)) return "contracted";
  if (/ბინის დაჯავშნა|ხელშეკრულების გაფორმება|ბე-?ს შეთანხმება/.test(name)) return "booked";
  if (/აქტიური მოლაპარაკება|ჯავშნის რიგი/.test(name)) return "active";
  return "lead";
}

export function classifyDealType(input: {
  stageId?: string | null;
  stageName?: string | null;
  grp?: string | null;
  categoryId?: number | null;
  changedDealId?: string | null;
  changeType?: string | null;
}): DealKind {
  const id = (input.stageId ?? "").trim();
  const name = (input.stageName ?? "").trim();
  const grp = input.grp ?? "";
  const cat = input.categoryId ?? null;
  // ორმხრივი ბმული (62055 ↔ 93774) თავისით ცვლილება არ არის — მხოლოდ ეტაპი 31.
  if (id.startsWith("C3:") || cat === 3 || cat === 4 || grp === "aftersale") return "other";
  if (id === CHANGE_STAGE_ID || grp === "change") return "change";
  if (id === CANCEL_STAGE_ID || grp === "cancel") return "cancel";
  if (grp === "contracted" || ((cat === 0 || cat === null) && !!name && CONTRACT_NAME.test(name))) return "sale";
  return "other";
}

/**
 * სინქრონიზაციის ფილტრი.
 * სრული გავლაც და ინკრემენტიც DATE_MODIFY-ითაა: 2025-ში შექმნილი და 2026-ში დაკონტრაქტებული გარიგება არ იკარგება.
 * ეტაპი 30/31 თარიღით საერთოდ არ იჭრება.
 */
export function bitrixDealListFilter(input: {
  cursorId: number;
  categories: number[];
  sinceIso: string;
  modifyFrom?: string | null;
  stageIds?: string[];
}): Record<string, unknown> {
  const filter: Record<string, unknown> = { ">ID": input.cursorId, CATEGORY_ID: input.categories };
  if (input.stageIds?.length) {
    filter.STAGE_ID = input.stageIds;
    return filter;
  }
  filter[">=DATE_MODIFY"] = input.modifyFrom || input.sinceIso;
  return filter;
}

function categoriesKey(categories: number[] | null | undefined): string {
  return [...(categories ?? [])].map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b).join(",");
}

/** since ან მილსადენების სია რომ შეიცვალოს (მაგ. [0] → [0,3,4]), ისტორია და last_modify თავიდან იწერება. */
export function syncPersistNeedsReset(
  persist: { since?: string | null; categories?: number[] | null },
  since: string,
  categories: number[],
): boolean {
  return persist.since !== since || categoriesKey(persist.categories) !== categoriesKey(categories);
}

/**
 * იგივე გასაღებიდან ბოლო ჩანაწერი რჩება, პირველად ნანახი რიგი კი არ იცვლება.
 * ერთ batch-ში განმეორებული PK Postgres-ს აგდებს:
 * ON CONFLICT DO UPDATE command cannot affect row a second time.
 */
export function dedupeBy<T>(rows: readonly T[], keyFn: (row: T) => unknown): T[] {
  const kept = new Map<unknown, T>();
  for (const row of rows) kept.set(keyFn(row), row);
  return [...kept.values()];
}

/** pending-ში გარიგების id ერთხელ. არსებული რიგი რჩება, ახალი id ბოლოს ემატება. */
export function mergePendingIds(pending: readonly number[], incoming: readonly number[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const id of pending) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  for (const id of incoming) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function isActiveContractStage(name: string | null | undefined): boolean {
  const n = (name ?? "").trim();
  return (ACTIVE_CONTRACT_STAGES as readonly string[]).includes(n);
}

export function isCompletionStage(name: string | null | undefined): boolean {
  return (name ?? "").trim() === "დასრულება";
}

export type DealTypeInput = {
  deal_type?: string | null;
  stage_id?: string | null;
  stageName?: string | null;
  grp?: string | null;
  category_id?: number | null;
  changed_deal_id?: string | null;
  change_type?: string | null;
};

function salesPipeline(deal: DealTypeInput): boolean {
  return (deal.category_id ?? SALES_PIPELINE) === SALES_PIPELINE;
}

/** შენახული ტიპი მხოლოდ Pipeline 0-ზე. ეტაპი 30/31 და C3:* უფრო ძლიერია, ვიდრე ბმული ან ძველი deal_type. */
export function resolveDealType(deal: DealTypeInput): DealKind {
  const id = (deal.stage_id ?? "").trim();
  const cat = deal.category_id ?? null;
  if (id.startsWith("C3:") || cat === 3 || cat === 4 || deal.grp === "aftersale") return "other";
  if (id === CHANGE_STAGE_ID || deal.grp === "change") return "change";
  if (id === CANCEL_STAGE_ID || deal.grp === "cancel") return "cancel";
  if (deal.deal_type === "sale" || deal.deal_type === "cancel" || deal.deal_type === "change") {
    if (cat === null || cat === SALES_PIPELINE) return deal.deal_type;
  }
  return classifyDealType({
    stageId: deal.stage_id,
    stageName: deal.stageName,
    grp: deal.grp,
    categoryId: deal.category_id,
  });
}

export function isSaleDeal(deal: DealTypeInput): boolean {
  if (!salesPipeline(deal)) return false;
  const id = (deal.stage_id ?? "").trim();
  if (id === CANCEL_STAGE_ID || id === CHANGE_STAGE_ID || id.startsWith("C3:")) return false;
  if (deal.grp === "cancel" || deal.grp === "change" || deal.grp === "aftersale") return false;
  if (resolveDealType(deal) !== "sale") return false;
  if (deal.stageName && isActiveContractStage(deal.stageName)) return true;
  return deal.grp === "contracted" || resolveDealType(deal) === "sale";
}

export function isCancelDeal(deal: DealTypeInput): boolean {
  if (!salesPipeline(deal)) return false;
  const id = (deal.stage_id ?? "").trim();
  if (id === CHANGE_STAGE_ID || id.startsWith("C3:")) return false;
  return id === CANCEL_STAGE_ID || deal.grp === "cancel" || resolveDealType(deal) === "cancel";
}

export function isChangeDeal(deal: DealTypeInput): boolean {
  if (!salesPipeline(deal)) return false;
  const id = (deal.stage_id ?? "").trim();
  if (id === CANCEL_STAGE_ID || id.startsWith("C3:")) return false;
  return id === CHANGE_STAGE_ID || deal.grp === "change" || resolveDealType(deal) === "change";
}

export function filterSalesStage<T extends { stageName: string }>(rows: T[], mode: "all" | "completion"): T[] {
  return rows.filter((row) => (mode === "completion" ? isCompletionStage(row.stageName) : isActiveContractStage(row.stageName)));
}

export function isProtectedSuperAdmin(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

/** ძველი admin/user მნიშვნელობები ახალ 4 როლზე გადადის. */
export function normalizeRole(role: string | null | undefined): AppRole {
  switch ((role ?? "").trim().toLowerCase()) {
    case "super_admin":
    case "admin":
      return "super_admin";
    case "executive":
      return "executive";
    case "department_head":
      return "department_head";
    default:
      return "viewer";
  }
}

export function cleanModules(value: unknown): ModuleKey[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(MODULE_KEYS);
  return [...new Set(value.map((item) => String(item)).filter((item): item is ModuleKey => allowed.has(item)))];
}

export function cleanReports(value: unknown): ReportKey[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(REPORT_KEYS);
  return [...new Set(value.map((item) => String(item)).filter((item): item is ReportKey => allowed.has(item)))];
}

export function cleanProjects(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => String(item).trim().toUpperCase()).filter((item) => /^[A-Z0-9][A-Z0-9 _-]{0,40}$/.test(item)))];
}

export type AccessProfile = {
  email?: string | null;
  role?: string | null;
  active?: boolean | null;
  modules?: string[] | null;
  reports?: string[] | null;
  project_scope?: string[] | null;
  can_export?: boolean | null;
  can_view_pii?: boolean | null;
  /** დროებითი უფლება: ამ დრომდე მოქმედებს (null — უვადოდ). */
  can_export_until?: string | null;
  can_view_pii_until?: string | null;
};

/** დროებითი უფლება ჯერ მოქმედებს? ცარიელი ვადა = უვადოდ. */
export function grantLive(until: string | null | undefined, now: number = Date.now()): boolean {
  if (!until) return true;
  const t = Date.parse(until);
  return Number.isNaN(t) ? true : t > now;
}

export const GRANT_UNTIL_MAX_DAYS = 366;

/** ადმინის მიერ მიცემული ვადა: null/"" → უვადოდ; სხვა შემთხვევაში მომავალი თარიღი, მაქს. 366 დღე. */
export function parseGrantUntil(value: unknown, now: number = Date.now()): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === "") return { ok: true, value: null };
  const t = Date.parse(String(value));
  if (Number.isNaN(t)) return { ok: false, error: "ვადის თარიღი არასწორია" };
  if (t <= now) return { ok: false, error: "ვადა მომავალი თარიღი უნდა იყოს" };
  if (t > now + GRANT_UNTIL_MAX_DAYS * 86_400_000) return { ok: false, error: "ვადა მაქსიმუმ 1 წელია" };
  return { ok: true, value: new Date(t).toISOString() };
}

export type EffectiveAccess = {
  role: AppRole;
  modules: string[];
  reports: string[];
  projectScope: string[];
  allProjects: boolean;
  canExport: boolean;
  canViewPii: boolean;
  manageUsers: boolean;
};

const FULL_ACCESS: EffectiveAccess = {
  role: "super_admin",
  modules: [...MODULE_KEYS],
  reports: [...REPORT_KEYS],
  projectScope: [],
  allProjects: true,
  canExport: true,
  canViewPii: true,
  manageUsers: true,
};

/**
 * სუპერ ადმინი (და G.dvali@biograpi.ge, რეგისტრის მიუხედავად) ყველა შეზღუდვას გვერდს უვლის.
 * დანარჩენებზე მოქმედებს შენახული ტოგლები. ცარიელი project_scope = ყველა პროექტი.
 * reports === undefined ნიშნავს ძველ ჩანაწერს (ყველა რეპორტი); ცარიელი მასივი — არცერთი.
 */
export function effectiveAccess(profile: AccessProfile | null | undefined): EffectiveAccess | null {
  if (!profile) return null;
  if (isProtectedSuperAdmin(profile.email)) return FULL_ACCESS;
  if (profile.active === false) return null;
  if (profile.role === "super_admin" || profile.role === "admin") return FULL_ACCESS;
  const role = normalizeRole(profile.role);
  const scope = profile.project_scope ?? [];
  return {
    role,
    modules: profile.modules ?? [],
    reports: profile.reports ?? [...REPORT_KEYS],
    projectScope: scope,
    allProjects: scope.length === 0,
    canExport: (profile.can_export ?? role !== "viewer") && grantLive(profile.can_export_until),
    canViewPii: (profile.can_view_pii ?? role !== "viewer") && grantLive(profile.can_view_pii_until),
    manageUsers: false,
  };
}

export function canSeeModule(profile: AccessProfile | null | undefined, module: string): boolean {
  const access = effectiveAccess(profile);
  return !!access && access.modules.includes(module);
}

export function canSeeReport(profile: AccessProfile | null | undefined, report: string): boolean {
  const access = effectiveAccess(profile);
  if (!access || !access.reports.includes(report)) return false;
  if ((REPORT_KEYS as readonly string[]).includes(report)) {
    const module = REPORT_MODULE[report as ReportKey];
    if ((module === "marketing" || module === "finance") && !access.modules.includes(module)) return false;
  }
  return true;
}

export function canManageUsers(profile: AccessProfile | null | undefined): boolean {
  return effectiveAccess(profile)?.manageUsers === true;
}

export function canExport(profile: AccessProfile | null | undefined): boolean {
  return effectiveAccess(profile)?.canExport === true;
}

export function canViewPii(profile: AccessProfile | null | undefined): boolean {
  return effectiveAccess(profile)?.canViewPii === true;
}

/** ცარიელი სკოპი ან სუპერ ადმინი — ყველა პროექტი. შედარება ნორმალიზებულ სახელზეა. */
export function projectAllowed(profile: AccessProfile | null | undefined, project: string | null | undefined): boolean {
  const access = effectiveAccess(profile);
  if (!access) return false;
  if (access.allProjects) return true;
  const name = (project ?? "").trim().toUpperCase();
  return access.projectScope.some((item) => item.toUpperCase() === name);
}

export function maskPersonName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "—";
  return trimmed.split(/\s+/).map((part) => `${part[0] ?? ""}.`).join(" ");
}

export function maskPersonalId(id: string | null | undefined): string {
  const compact = (id ?? "").replace(/\s/g, "");
  if (!compact) return "—";
  if (compact.length <= 4) return "••••";
  return `${"•".repeat(compact.length - 4)}${compact.slice(-4)}`;
}

export function displayPersonName(profile: AccessProfile | null | undefined, name: string | null | undefined): string {
  if (!name) return "—";
  return canViewPii(profile) ? name : maskPersonName(name);
}

export function displayPersonalId(profile: AccessProfile | null | undefined, id: string | null | undefined): string {
  if (!id) return "—";
  return canViewPii(profile) ? id : maskPersonalId(id);
}

/** IndexedDB გასაღები: უფლების ცვლილება დღიურ სინქს არ ელოდება. */
export function accessCacheStamp(profile: (AccessProfile & { updated_at?: string | null }) | null | undefined): string {
  if (!profile) return "anon";
  const scope = [...(profile.project_scope ?? [])].map((item) => item.toUpperCase()).sort().join(",");
  const reports = [...(profile.reports ?? [])].sort().join(",");
  return [
    profile.updated_at ?? "",
    profile.role ?? "",
    profile.can_view_pii ? "1" : "0",
    profile.can_export ? "1" : "0",
    scope,
    reports,
  ].join("|");
}

export function defaultGrants(role: AppRole): { modules: ModuleKey[]; reports: ReportKey[]; can_export: boolean; can_view_pii: boolean } {
  // marketing_analytics: სუპერ ადმინი / ადმინი (FULL_ACCESS) და აღმასრულებელი. გაყიდვების department_head და viewer — არა.
  if (role === "super_admin" || role === "executive") {
    return { modules: [...MODULE_KEYS], reports: [...REPORT_KEYS], can_export: true, can_view_pii: true };
  }
  if (role === "department_head") {
    return {
      modules: ["sales"],
      reports: ["overview", "sales_report", "cancellations_report", "apartment_changes_report", "funnel", "lead_cycle", "deals", "booking_sla", "contact_deals"],
      can_export: true,
      can_view_pii: true,
    };
  }
  return { modules: ["sales"], reports: ["overview", "sales_report"], can_export: false, can_view_pii: false };
}

export const MIN_PASSWORD_LENGTH = 8;

/** ცარიელი ან მოკლე პაროლი, ან დაუდასტურებელი გამეორება. confirm გამოტოვებულია — მხოლოდ სიგრძე მოწმდება. */
export function passwordError(password: string, confirm?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return "პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს";
  if (confirm !== undefined && password !== confirm) return "პაროლები არ ემთხვევა";
  return null;
}

export function passwordUpdateMessage(errorMessage: string): string {
  const msg = errorMessage.toLowerCase();
  if (msg.includes("should be different")) return "ახალი პაროლი ძველისგან უნდა განსხვავდებოდეს";
  if (msg.includes("auth session missing") || msg.includes("session missing")) return "სესია ვერ მოიძებნა — თავიდან შედი";
  return errorMessage;
}

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim().toLowerCase());
}

/**
 * ახალი ანგარიშის როლი.
 * დაცული ელ-ფოსტა ყოველთვის სუპერ ადმინია.
 * სუპერ ადმინის როლს მხოლოდ სუპერ ადმინი ანიჭებს.
 */
export function roleForNewUser(input: {
  email: string;
  requestedRole?: unknown;
  callerEmail?: string | null;
  callerRole?: string | null;
}): { role: AppRole } | { error: string } {
  const requested = isProtectedSuperAdmin(input.email)
    ? "super_admin"
    : normalizeRole(typeof input.requestedRole === "string" ? input.requestedRole : undefined);
  const callerIsSuper = isProtectedSuperAdmin(input.callerEmail) || normalizeRole(input.callerRole) === "super_admin";
  if (requested === "super_admin" && !callerIsSuper) {
    return { error: "სუპერ ადმინის შექმნა მხოლოდ სუპერ ადმინს შეუძლია" };
  }
  return { role: requested };
}

export type PrivilegePatch = {
  full_name?: unknown;
  role?: unknown;
  active?: unknown;
  modules?: unknown;
  reports?: unknown;
  project_scope?: unknown;
  can_export?: unknown;
  can_view_pii?: unknown;
  can_export_until?: unknown;
  can_view_pii_until?: unknown;
};

function coversAll<T extends string>(have: readonly T[], need: readonly T[]): boolean {
  return need.every((key) => have.includes(key));
}

/**
 * დაცული სუპერ ადმინის შენახვა უარყოფილია მხოლოდ მაშინ, როცა გადმოცემული ველები
 * სრულ წვდომას რეალურად ავიწროებს. სახელის შეცვლა და სრული უფლებების ხელახლა შენახვა დაშვებულია.
 */
export function protectedSuperAdminUpdateNarrows(body: PrivilegePatch): boolean {
  if (body.role !== undefined) {
    const role = typeof body.role === "string" ? normalizeRole(body.role) : null;
    if (role !== "super_admin") return true;
  }
  if (body.active === false) return true;
  if (body.can_export === false) return true;
  if (body.can_view_pii === false) return true;
  if (body.can_export_until !== undefined && body.can_export_until !== null && body.can_export_until !== "") return true;
  if (body.can_view_pii_until !== undefined && body.can_view_pii_until !== null && body.can_view_pii_until !== "") return true;
  if (body.modules !== undefined && !coversAll(cleanModules(body.modules), MODULE_KEYS)) return true;
  if (body.reports !== undefined && !coversAll(cleanReports(body.reports), REPORT_KEYS)) return true;
  if (body.project_scope !== undefined && cleanProjects(body.project_scope).length > 0) return true;
  return false;
}

/** დადასტურებულ ან უკვე შესულ მომხმარებელს აღდგენის ბმული სჭირდება, დანარჩენს — მოწვევის. */
export function authLinkKind(user: {
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  last_sign_in_at?: string | null;
}): "invite" | "recovery" {
  if (user.email_confirmed_at || user.confirmed_at || user.last_sign_in_at) return "recovery";
  return "invite";
}

export type IssuedAuthLinkType = "invite" | "recovery";

/** პროდაქშენის ჰოსტი. SITE_URL-ის origin-თან ერთად ესაა redirect_to-ს ნებადართული სია. */
export const CANONICAL_AUTH_ORIGIN = "https://reports.biograpi.ge";

function httpOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function isAllowedAuthOrigin(value: string, siteUrlEnv: string | null | undefined): boolean {
  const origin = httpOrigin(value);
  if (!origin) return false;
  if (origin === CANONICAL_AUTH_ORIGIN) return true;
  const envOrigin = httpOrigin(typeof siteUrlEnv === "string" ? siteUrlEnv.trim() : "");
  return !!envOrigin && origin === envOrigin;
}

/**
 * ბმულის ბაზა ჯერ SITE_URL-ია.
 * კლიენტის redirect_to მიიღება მხოლოდ მაშინ, როცა მისი origin ემთხვევა SITE_URL-ის origin-ს
 * ან https://reports.biograpi.ge-ს. სხვა ჰოსტი იგნორირდება.
 */
export function resolveAuthLinkSite(redirectTo: unknown, siteUrlEnv: string | null | undefined): string {
  const env = typeof siteUrlEnv === "string" ? siteUrlEnv.trim() : "";
  const requested = typeof redirectTo === "string" ? redirectTo.trim() : "";
  if (!requested || !isAllowedAuthOrigin(requested, env)) return env;
  return requested;
}

/** საიტის ბაზა SITE_URL / redirect_to-დან. ჰოსტი აქ არ იწერება. */
export function scannerSafeAuthLink(site: string, input: { hashedToken: string; type: IssuedAuthLinkType; email: string }): string {
  const trimmed = site.trim().replace(/[?#].*$/, "");
  if (!trimmed) throw new Error("SITE_URL არ არის დაყენებული");
  const base = trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  const q = [
    `token_hash=${encodeURIComponent(input.hashedToken)}`,
    `type=${encodeURIComponent(input.type)}`,
    `email=${encodeURIComponent(input.email)}`,
  ].join("&");
  return `${base}#/auth/confirm?${q}`;
}

/**
 * generateLink-ის action_link (/auth/v1/verify) ერთჯერადია და მესენჯერის გადახედვა მას ხარჯავს.
 * ბმული იგება hashed_token-ით, კოდი კი email_otp-ით.
 */
export function authLinkFromGenerateData(
  data: { properties?: { hashed_token?: unknown; email_otp?: unknown; action_link?: unknown } } | null | undefined,
  input: { type: IssuedAuthLinkType; email: string; site: string },
): { invite_link: string; code: string } {
  const hashed = data?.properties?.hashed_token;
  const code = data?.properties?.email_otp;
  if (typeof hashed !== "string" || !hashed) throw new Error("ბმული ვერ შეიქმნა");
  if (typeof code !== "string" || !code) throw new Error("კოდი ვერ შეიქმნა");
  return {
    invite_link: scannerSafeAuthLink(input.site, { hashedToken: hashed, type: input.type, email: input.email }),
    code,
  };
}

/**
 * bitrix-sync-ის ერთი HTTP გამოძახება 25 წამში უნდა ჩაეტიოს (მობილური/Safari ტაიმაუტი).
 * გაგრძელებების ჭერი პროპორციულად იზრდება, რომ ჯამური დრო ძველ 40×110წმ ბიუჯეტს არ ჩამორჩეს.
 */
export const SYNC_BUDGET_MS = 25_000;
const PREVIOUS_SYNC_BUDGET_MS = 110_000;
const PREVIOUS_SYNC_CONTINUATION_LIMIT = 40;
export const SYNC_CONTINUATION_LIMIT = Math.ceil((PREVIOUS_SYNC_CONTINUATION_LIMIT * PREVIOUS_SYNC_BUDGET_MS) / SYNC_BUDGET_MS);

export function syncCallShouldContinue(input: { done?: boolean; busy?: boolean; calls: number; limit?: number }): boolean {
  if (input.done || input.busy) return false;
  return input.calls < (input.limit ?? SYNC_CONTINUATION_LIMIT);
}

export function syncProgressText(input: { step: number; phase?: string | null; deals?: number | null }): string {
  const phase = input.phase || "—";
  const deals = input.deals ?? 0;
  return `მიმდინარეობს… ნაბიჯი ${input.step}, ეტაპი: ${phase}, გარიგებები: ${deals}`;
}

/** სამი დაჯავშნილი ეტაპი Pipeline 0-ში. შიდა გადასვლა მათ შორის ჯავშნის დასაწყისი არ არის. */
export const BOOKED_STAGE_IDS = ["UC_5MVO1H", "UC_CJOUU6", "UC_VBOXJO"] as const;
export type BookedStageId = (typeof BOOKED_STAGE_IDS)[number];

export const BOOKED_STAGE_LABEL: Record<BookedStageId, string> = {
  UC_5MVO1H: "ბეს შეთანხმება",
  UC_CJOUU6: "ბინის დაჯავშნა",
  UC_VBOXJO: "ხელშეკრულების გაფორმება",
};

export const SLA_LIMIT_DAYS = 7;
export const DEFAULT_BOOKING_COMMENT = "შეთანხმებულია ჯავშნის ხანგრძლივობა";
export const LEGACY_BOOKING_BEFORE = "2026-01-01";

/** 2025-ში ჩარჩენილი ჯავშნები, რომლებიც DATE_CREATE >= since-ით იკარგებოდა. სინქი მათ ეტაპით იღებს, არა ამ სიით. */
export const LEGACY_STUCK_DEAL_IDS = [45265, 63303, 63304, 63305, 63306, 63307, 63308, 63447, 63448, 63449] as const;

/** დახარვეზებული ხელშეკრულება Pipeline 0-ში. ჯგუფი („contracted“) ამ ეტაპს არ ცვლის. */
export const DEFECTIVE_STAGE_ID = "UC_JZUOYF";

/** ეტაპი 30/31, აქტიური ჯავშანი და დახარვეზებული ხელშეკრულება — შექმნის თარიღით არ იჭრება. */
export const UNDATED_DEAL_STAGE_IDS = [CANCEL_STAGE_ID, CHANGE_STAGE_ID, ...BOOKED_STAGE_IDS, DEFECTIVE_STAGE_ID] as const;

export type SlaStatus = "ok" | "breach";
export type BookingExitType = "contracted" | "lost" | "other" | "back";

export const SLA_STATUS_LABEL: Record<SlaStatus, string> = {
  ok: "OK ≤ 7 დღე",
  breach: "დარღვევა > 7 დღე",
};

export const EXIT_TYPE_LABEL: Record<BookingExitType, string> = {
  contracted: "კონტრაქტი",
  lost: "წაგებული",
  other: "სხვა",
  back: "უკან დაბრუნება",
};

export type HistoryStamp = {
  stage_id: string;
  created_time: string;
  category_id?: number | null;
};

export function isBookedStage(stageId: string | null | undefined): boolean {
  return (BOOKED_STAGE_IDS as readonly string[]).includes(stageId ?? "");
}

/** აქტიური ჯავშანი და 30/31 — DATE_CREATE / DATE_MODIFY საერთოდ არ იჭრება. */
export function undatedDealListFilter(cursorId: number): Record<string, unknown> {
  return bitrixDealListFilter({
    cursorId,
    categories: [SALES_PIPELINE],
    sinceIso: "1970-01-01T00:00:00+04:00",
    stageIds: [...UNDATED_DEAL_STAGE_IDS],
  });
}

/**
 * ჩვეულებრივი ისტორია იჭრება CREATED_TIME-ით.
 * კონკრეტული გარიგების (მაგ. 45265) ისტორიას თარიღის ფილტრი არ აქვს.
 */
export function bitrixStageHistoryFilter(input: {
  cursorId: number;
  ownerId?: number | null;
  sinceIso?: string | null;
}): Record<string, unknown> {
  const filter: Record<string, unknown> = { ">ID": input.cursorId };
  if (input.ownerId != null) {
    filter.OWNER_ID = input.ownerId;
    return filter;
  }
  if (input.sinceIso) filter[">=CREATED_TIME"] = input.sinceIso;
  return filter;
}

export function tbilisiDay(value: string | number | Date): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tbilisi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return year && month && day ? `${year}-${month}-${day}` : "";
}

/** კალენდარული დღეები თბილისის თარიღით. იგივე დღე = 0. */
export function calendarDaysBetween(from: string | number | Date, to: string | number | Date): number | null {
  const start = tbilisiDay(from);
  const end = tbilisiDay(to);
  if (!start || !end) return null;
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Math.round(ms / 86400000);
}

export function slaStatus(days: number | null | undefined): SlaStatus | null {
  if (days === null || days === undefined || !Number.isFinite(days)) return null;
  return days > SLA_LIMIT_DAYS ? "breach" : "ok";
}

export function bookingCommentText(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed || DEFAULT_BOOKING_COMMENT;
}

/** Bitrix-ის თარიღი → ISO, რომელიც Date.parse-ს ესმის. ცარიელი მნიშვნელობა არ არის თარიღი. */
export function parseBitrixDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const raw = String(Array.isArray(value) ? value[0] ?? "" : value).trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T00:00:00+04:00`;
  const dmy = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}T${dmy[4] ?? "00"}:${dmy[5] ?? "00"}:${dmy[6] ?? "00"}+04:00`;
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

function stampMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00+04:00`) : Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function earlierStamp(current: string | null, candidate: string | null): string | null {
  if (!current) return candidate;
  if (!candidate) return current;
  const left = stampMs(current);
  const right = stampMs(candidate);
  if (left === null) return candidate;
  if (right === null) return current;
  return left <= right ? current : candidate;
}

function historyInSalesPipeline(row: HistoryStamp): boolean {
  return row.category_id === undefined || row.category_id === null || row.category_id === 0;
}

/**
 * booked_at = Pipeline 0-ის სამ დაჯავშნილ ეტაპზე ყველაზე ადრეული CREATED_TIME.
 * ისტორია არ არის → UF_CRM_1763463082411, შემდეგ UF_CRM_1689172429932.
 * უკვე ჩაწერილი უფრო ადრეული თარიღი არ გადაიწერება (შიდა გადასვლა და ხელახალი შესვლა).
 */
export function resolveBookedAt(input: {
  categoryId: number | null | undefined;
  history?: HistoryStamp[] | null;
  existingBookedAt?: string | null;
  fallbackPrimary?: unknown;
  fallbackSecondary?: unknown;
}): string | null {
  if ((input.categoryId ?? null) !== SALES_PIPELINE) return null;
  let fromHistory: string | null = null;
  for (const row of input.history ?? []) {
    if (!historyInSalesPipeline(row) || !isBookedStage(row.stage_id)) continue;
    if (stampMs(row.created_time) === null) continue;
    fromHistory = earlierStamp(fromHistory, row.created_time);
  }
  const fallback = parseBitrixDate(input.fallbackPrimary) ?? parseBitrixDate(input.fallbackSecondary);
  const candidate = fromHistory ?? fallback;
  if (!candidate) return input.existingBookedAt ?? null;
  return earlierStamp(input.existingBookedAt ?? null, candidate);
}

/** პირველი ისტორიის ჩანაწერი booked_at-ის შემდეგ, რომელიც სამ დაჯავშნილ ეტაპში აღარ არის. */
export function nextStageAfterBooking(bookedAt: string, history: HistoryStamp[]): { stageId: string; at: string } | null {
  const start = stampMs(bookedAt);
  if (start === null) return null;
  let best: { stageId: string; at: string; t: number } | null = null;
  for (const row of history) {
    if (!historyInSalesPipeline(row) || isBookedStage(row.stage_id)) continue;
    const at = stampMs(row.created_time);
    if (at === null || at <= start) continue;
    if (!best || at < best.t) best = { stageId: row.stage_id, at: row.created_time, t: at };
  }
  return best ? { stageId: best.stageId, at: best.at } : null;
}

export function lastBookedStageId(history: HistoryStamp[]): string | null {
  let best: { id: string; t: number } | null = null;
  for (const row of history) {
    if (!historyInSalesPipeline(row) || !isBookedStage(row.stage_id)) continue;
    const at = stampMs(row.created_time);
    if (at === null) continue;
    if (!best || at >= best.t) best = { id: row.stage_id, t: at };
  }
  return best?.id ?? null;
}

export function bookingExitType(
  stageId: string,
  stageName?: string | null,
  semantics?: string | null,
  categoryId = SALES_PIPELINE,
): BookingExitType {
  const grp = classifyStageGroup(stageId, stageName ?? "", semantics ?? null, categoryId);
  if (grp === "contracted") return "contracted";
  if (grp === "lost") return "lost";
  if (grp === "lead" || grp === "active") return "back";
  return "other";
}

export function isLegacyStuckBooking(active: boolean, bookedAt: string | null | undefined): boolean {
  if (!active || !bookedAt) return false;
  const day = tbilisiDay(bookedAt);
  return !!day && day < LEGACY_BOOKING_BEFORE;
}

export function medianNumber(values: number[]): number | null {
  const nums = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

export type BookingFacts = {
  bookedAt: string | null;
  active: boolean;
  daysInBooking: number | null;
  sla: SlaStatus | null;
  legacy: boolean;
  nextStageDays: number | null;
  exitType: BookingExitType | null;
  exitStageId: string | null;
  bookedStageId: string | null;
  comment: string;
};

export function bookingFacts(input: {
  categoryId: number | null | undefined;
  stageId: string;
  bookedAt?: string | null;
  bookingComment?: string | null;
  history?: HistoryStamp[] | null;
  fallbackPrimary?: unknown;
  fallbackSecondary?: unknown;
  stageName?: (stageId: string) => string;
  stageSemantics?: (stageId: string) => string | null;
  dateModify?: string | null;
  now?: string | number | Date;
}): BookingFacts {
  const now = input.now ?? Date.now();
  const history = input.history ?? [];
  const active = (input.categoryId ?? null) === SALES_PIPELINE && isBookedStage(input.stageId);
  const bookedAt = resolveBookedAt({
    categoryId: input.categoryId,
    history,
    existingBookedAt: input.bookedAt,
    fallbackPrimary: input.fallbackPrimary,
    fallbackSecondary: input.fallbackSecondary,
  });
  let exit = !active && bookedAt ? nextStageAfterBooking(bookedAt, history) : null;
  if (!active && bookedAt && !exit && input.dateModify && !isBookedStage(input.stageId)) {
    const modified = stampMs(input.dateModify);
    const start = stampMs(bookedAt);
    if (modified !== null && start !== null && modified > start) exit = { stageId: input.stageId, at: input.dateModify };
  }
  const end = active ? now : (exit?.at ?? now);
  const days = bookedAt ? calendarDaysBetween(bookedAt, end) : null;
  const nextStageDays = !active && bookedAt && exit ? calendarDaysBetween(bookedAt, exit.at) : null;
  const nameOf = input.stageName ?? ((id: string) => id);
  const semOf = input.stageSemantics ?? (() => null);
  return {
    bookedAt,
    active,
    daysInBooking: days,
    sla: bookedAt ? slaStatus(days) : null,
    legacy: isLegacyStuckBooking(active, bookedAt),
    nextStageDays,
    exitType: exit ? bookingExitType(exit.stageId, nameOf(exit.stageId), semOf(exit.stageId)) : null,
    exitStageId: exit?.stageId ?? null,
    bookedStageId: active ? input.stageId : lastBookedStageId(history),
    comment: bookingCommentText(input.bookingComment),
  };
}

/**
 * შემდეგი ციკლის DATE_MODIFY watermark.
 * ციკლი გვერდებს ID-ით კითხულობს და რამდენიმე გამოძახებას (ხან საათს) გრძელდება. თუ watermark = max(DATE_MODIFY),
 * ციკლის განმავლობაში შეცვლილი გარიგება, რომლის ID-ც კურსორმა უკვე გაიარა, მომდევნო ციკლშიც აღარ მოხვდება.
 * ამიტომ watermark ციკლის დაწყებაზე `overlapMin` წუთით ადრე ჩერდება. upsert იდემპოტენტურია — გადაფარვა უსაფრთხოა.
 * null — ახალი watermark არ არის (გამომძახებელი ძველს ტოვებს).
 */
export function nextModifyWatermark(maxModify: string | null | undefined, cycleStartedAt: string | null | undefined, overlapMin = 15): string | null {
  if (!maxModify) return null;
  const max = Date.parse(maxModify);
  if (!Number.isFinite(max)) return maxModify;
  const started = cycleStartedAt ? Date.parse(cycleStartedAt) : NaN;
  if (!Number.isFinite(started)) return maxModify;
  return new Date(Math.min(max, started - overlapMin * 60_000)).toISOString();
}

/**
 * შეცდომის ტექსტიდან საიდუმლოების მოშლა, სანამ sync_runs / sync_state-ში ჩაიწერება ან კლიენტს დაუბრუნდება
 * (ორივეს ყველა ადმინი კითხულობს). Deno-ს ქსელის შეცდომა სრულ URL-ს შეიცავს: …/rest/<user>/<token>/method.json
 */
export function redactSyncSecrets(text: string, secrets: (string | null | undefined)[] = []): string {
  let out = String(text ?? "").replace(/(\/rest\/\d+\/)[^/\s"'?]+/g, "$1***");
  for (const secret of secrets) {
    if (secret && secret.length >= 6) out = out.split(secret).join("***");
  }
  return out;
}

/**
 * საათობრივი (სამუშაო საათების) გაშვება: მხოლოდ შეცვლილი გარიგებები, ისტორია და ტასკები.
 * დღიური ნაწილები (ჩარიცხვები, განვადება, ფასები, წაშლილების შემოწმება) მხოლოდ ღამის სრულ ციკლში რჩება.
 * ღია ციკლის გაგრძელებისას სრული მოთხოვნა „მსუბუქს“ სრულად აქცევს, მსუბუქი კი სრულს არ ამსუბუქებს.
 */
export function syncCycleLight(openLight: boolean | null | undefined, isNewCycle: boolean, requestedLight: boolean): boolean {
  if (isNewCycle) return requestedLight;
  return !!openLight && requestedLight;
}

/** sync_runs.trigger → ადმინის ცხრილის ტექსტი. */
export function syncTriggerLabel(trigger: string | null | undefined): string {
  if (trigger === "hourly") return "საათობრივი";
  if (trigger === "cron") return "ავტომატური";
  return "ხელით";
}

/** წაშლილი გარიგებების კვირეული შემოწმება: ბოლო შემოწმებიდან 7 დღე გავიდა (ან არასდროს ყოფილა). */
export const RECONCILE_EVERY_DAYS = 7;
export function reconcileDue(lastAt: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!lastAt) return true;
  const t = Date.parse(lastAt);
  if (!Number.isFinite(t)) return true;
  return nowMs - t >= RECONCILE_EVERY_DAYS * 86_400_000;
}

/**
 * უსაფრთხოების ზღვარი: თუ ერთ შემოწმებაზე „წაშლილად“ max(100, 2%) გარიგებაზე მეტი გამოდის,
 * ეს Bitrix-ის ან webhook-ის პრობლემაა და არაფერი არქივდება.
 */
export function reconcileTooMany(candidates: number, checked: number): boolean {
  return candidates > Math.max(100, Math.ceil(checked * 0.02));
}

/** crm.deal.get-ის შეცდომა ნიშნავს წაშლას მხოლოდ მაშინ, როცა Bitrix პირდაპირ „Not found“-ს ამბობს. */
export function bitrixSaysNotFound(err: { error?: unknown; error_description?: unknown } | null | undefined): boolean {
  if (!err) return false;
  return /not\s*found/i.test(`${err.error ?? ""} ${err.error_description ?? ""}`);
}

/**
 * Bitrix-ის პორტალის მისამართი ბმულებისთვის. app_settings.bitrix_portal_url-ს ადმინი წერს, ამიტომ href-ში
 * მხოლოდ დაშვებული მისამართი ჩაიწერება (javascript: და სხვა დომენი — არა). ბაზაშიც იგივე CHECK დგას.
 */
export const BITRIX_PORTAL_DEFAULT = "https://crm.biograpi.ge";
/** ახალი მისამართი აქაც და ბაზის CHECK-შიც (app_settings_bitrix_portal_url_check) უნდა დაემატოს. */
export const BITRIX_PORTAL_ALLOWED: readonly string[] = [BITRIX_PORTAL_DEFAULT];
export function safeBitrixPortal(url: unknown): string {
  const s = typeof url === "string" ? url.trim().replace(/\/+$/, "") : "";
  return BITRIX_PORTAL_ALLOWED.includes(s.toLowerCase()) ? s.toLowerCase() : BITRIX_PORTAL_DEFAULT;
}

/** Bitrix-ის მრავალმნიშვნელოვანი ველი (PHONE / EMAIL): მხოლოდ WORK ტიპის მნიშვნელობები, ", "-ით. */
export function bitrixWorkValues(items: unknown): string | null {
  if (!Array.isArray(items)) return null;
  const values = items
    .filter((it: any) => it && String(it.VALUE_TYPE ?? "").toUpperCase() === "WORK")
    .map((it: any) => String(it.VALUE ?? "").trim())
    .filter(Boolean);
  return values.length ? [...new Set(values)].join(", ") : null;
}

/** crm.contact.list-ის ჩანაწერი → bx_contacts-ის სტრიქონი (Cold Leads). */
export function contactRow(c: any): { id: number; name: string | null; work_phone: string | null; work_email: string | null; synced_at: string } {
  const name = [c?.NAME, c?.LAST_NAME].filter(Boolean).join(" ").trim();
  return {
    id: Number(c?.ID),
    name: name || null,
    work_phone: bitrixWorkValues(c?.PHONE),
    work_email: bitrixWorkValues(c?.EMAIL),
    synced_at: new Date().toISOString(),
  };
}
