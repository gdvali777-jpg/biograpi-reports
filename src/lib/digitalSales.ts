// „დიჯიტალ გაყიდვები“ — აგრეგაცია, KPI, ცხრილები, 4 ჩარტი და უფლებები.
// კლასიფიკაცია ემთხვევა public.digital_sales_class_source / class_info (PR A).
// თუ გარიგებას class_source / class_info უკვე აქვს (RPC), ის სჭარბობს.

import { canSeeModule, canSeeReport, isProtectedSuperAdmin, normalizeRole, REPORT_MODULE, type AccessProfile } from "./domain";
import { MULTI_PROJECT, NO_PROJECT, normalizeProject } from "./brand";
import { isTrashStage } from "./trash";
import { EARLIEST_DATA_MONTH, currentMonthKey, georgianMonthLabel, listMonthKeys } from "./monthPicker";

export const DIGITAL_SALES_REPORT = "digital_sales" as const;

export const MODE_HINT =
  "კოჰორტა: გაყინვამდე ოდესმე მიაღწია აქტიურს (F) ან ჯავშანს (H). თვის აქტივობა: გადასვლა სწორედ ამ თვეში მოხდა — F და H მხოლოდ თვის ფანჯარას ითვლის.";

/** იან–ნოე 2026 (`is_reconstructed`): ატრიბუტები მიმდინარეა, ეტაპი ისტორიიდანაა. */
export const RECONSTRUCTED_NOTE =
  "წყარო, „რა არხით გაიგო“ და ღირებულება მიმდინარე მნიშვნელობებია, არა გაყინვის მომენტის. ეტაპი გაყინვაზე აღდგენილია ეტაპების ისტორიიდან.";

export const VELOCITY_BUSINESS_DAY_NOTE =
  "სიჩქარე კალენდარულ დღეებშია. ჩარტზე მედიანაა; ცხრილში მედიანა და საშუალო.";

export const OUTLIER_DAYS = 180;

const MONTHS_SHORT = ["იან", "თებ", "მარ", "აპრ", "მაი", "ივნ", "ივლ", "აგვ", "სექ", "ოქტ", "ნოე", "დეკ"];

/** PR A: digital_sales_class_source-ის ციფრული source_id, CALLBACK-ის ჩათვლით. */
const DIG_SRC = new Set([
  "UC_M0XL7H", "23", "UC_N44GW4", "2|FBINSTAGRAMDIRECT", "WEBFORM", "18", "5", "UC_H7GWVQ",
  "WEB_3D_TOUR", "21", "19", "20", "22", "17", "9", "10", "9|PACT_WHATSAPP_CONNECTOR_69345", "6", "CALLBACK",
  "24", // Web - 2027 Banner (GD 15.12.2026)
]);
const DIG_IC = new Set(["FB", "Insta", "ვებ-გვერდი", "Website Chat Respond.io", "Respond.io", "ონლაინ მედია", "ვებ-გამომწერი", "Linkedin",
  "Web - 2027 Banner", // GD 18.12.2026: არხადაც დიჯიტალია (წყარო 24 უკვე დიჯიტალი იყო)
]);
const EXCL_IC = new Set(["Solo გადმომისამართება", "Solo", "გარე რეკლამა"]);
const CALL_SRC = new Set(["CALL", "1"]);
const EXCL_SRC = new Set(["14", "7"]);

/** Pipeline 0-ის სრული სარეზერვო სახელები. ცოცხალი `bx_stages.name` სჭარბობს, თუ ცარიელი ან თავად კოდი არ არის. */
export const JUNK_STAGE_LABELS: Record<string, string> = {
  "1": "ფასი",
  "2": "ცუდი ადგილმდებარეობა",
  "3": "დასრულების ვადები",
  "4": "ეზო",
  "5": "გადახდის პირობები",
  "6": "ხმაური",
  "7": "ბინის გეგმარება-ზომა",
  "8": "ბინის გეგმარება- ცალკე სამზარეულო",
  "9": "ჩაბარების კონდინცია",
  "10": "მოვლა-პატრონობა",
  "11": "მაღალსართულიანობა",
  "12": "მულტიფუნქციურიობა",
  "13": "ხედი",
  "14": "წინარე რეგისტრაციაზე უარი",
  "15": "გარე ავტოსადგომების არქონა",
  "16": "ავტოსადგომის ფასი",
  "17": "აივნის სიდიდე",
  "18": "კორიდორული სისტემა",
  "19": "დაიჯანკა After Sale -დან",
  "20": "კომერციული ფართი",
  "21": "Trash",
  "22": "მომლოდინეთა სია მატიანი (წერეთელი)",
  "23": "მომლოდინეთა სია ჰისნი (ისანი)",
  "24": "კომენტარი",
  "25": "სხვა დეველოპერთან შეიძინა ბინა",
  "26": "ამ ეტაპზე თავს იკავებს/აღარ არის დაინტერესებული",
  "27": "სხვა ბინა დაჯავშნა",
  "28": "მომლოდნიეთა სია პენტ ჰაუსი საკენი",
  "29": "მატიანის პენტაუსის მომლოდინეთა სია",
  "30": "ხელშეკრულების გაუქმება",
  "31": "ბინის ცვლილება",
  "32": "\"შანტანის\" მომლოდინეთა სია",
  "34": "მომლოდინეთა სია იპოდრომი",
  "35": "ბარეს მომლოდინეთა სია",
  "36": "ჰისნის მეორე ბლოკის მომლოდინეთა სია",
  "38": "სამომავლო პროექტების მომლოდინეთა სია",
  "39": "ლიბრეტოს მომლოდინეთა სია",
  "40": "დაირას მომლოდინეთა სია",
  "41": "cx ქეისი",
  "42": "მოზაიკას მომლოდინეთა სია",
  "43": "გარდანის მომლოდინეთა სია",
  "44": "ვაშლიჯვრის/კამარას მომლოდინეთა სია",
  "45": "1824 - ის მომლდოინეთა სია",
  "47": "ბოჰემას მომლოდინეთა სია",
  "48": "ჰისნის მესამე ბლოკის მომლოდინეთა სია",
  "49": "ჰისნის მეოთხე ბლოკის მომლოდინეთა სია",
  "50": "ტრამპ თაუერის მომლოდინეთა სია",
  "51": "მაუდის მომლოდინეთა სია",
  "52": "გელოვანის მომლოდინეთა სია",
  LOSE: "კარგი ლიდი",
  UC_4QX3D3: "ევექსის ცხელი ხაზის ნომერი",
  UC_72WGEU: "ვერ დავუკავშირდით",
  UC_C7O4PK: "გაფორმდა სხვა ბინა",
  UC_HESNDI: "მიიღო ზოგადი ინფორმაცია",
  UC_V9HJJ4: "შეთავაზება",
};

export type StageNameMap = Readonly<Record<string, string>>;

export const DELTA_TYPE_LABEL: Record<string, string> = {
  LATE_ADD: "დაგვიანებული დამატება",
  CANCELLED: "გაუქმება",
  STAGE_OUT: "ეტაპიდან გასვლა",
  CONTRACT_DATE_CHANGED: "ხელშეკრულების თარიღი",
  SOURCE_CHANGED: "წყარო",
  INFO_CHANNEL_CHANGED: "არხი",
  PRICE_CHANGED: "ღირებულება",
  DELETED: "წაშლა",
};

export type DigitalClass = "digital" | "non_digital" | "excluded" | "unknown";
export type DigitalMode = "A" | "B";
export type Cut = "source" | "info";

export type DigitalDeal = {
  deal_id: number;
  project_raw: string | null;
  source_id: string | null;
  source_label: string | null;
  info_channel: string | null;
  class_source: DigitalClass | null;
  class_info: DigitalClass | null;
  stage_id_at_cutoff: string | null;
  date_create: string | null;
  contract_date: string | null;
  t2: string | null;
  t3: string | null;
  t4: string | null;
  t5: string | null;
  in_c: boolean;
  in_d_a: boolean;
  in_f_a: boolean;
  in_h_a: boolean;
  in_d_b: boolean;
  in_f_b: boolean;
  in_h_b: boolean;
  in_j: boolean;
  is_junk: boolean;
  junk_stage: string | null;
};

export type MonthMeta = {
  month: string;
  dataSource: "live" | "snapshot";
  isReconstructed: boolean;
  cutoffAt: string | null;
  snapshotId: number | null;
  hasSnapshot: boolean;
};

export type SnapshotHeader = {
  id: number;
  is_reconstructed: boolean;
  cutoff_at: string | null;
};

export type MonthlyKpi = {
  month: string;
  dataSource: "live" | "snapshot";
  isReconstructed: boolean;
  deltaCount: number;
  cTotal: number;
  cDig: number;
  dADig: number;
  fADig: number;
  hADig: number;
  dBDig: number;
  fBDig: number;
  hBDig: number;
  jTotal: number;
  jDig: number;
  hATotal: number;
  junkDig: number;
  trashDig: number;
};

/** ყველა წყაროს თვიური მაჩვენებლები (digital_sales_monthly_kpis_all). */
export type MonthlyKpiAll = { month: string; c: number; dA: number; fA: number; hA: number; dB: number; fB: number; hB: number; j: number };

export type DeltaRow = {
  id: number;
  dealId: number;
  changeType: string;
  metric: string;
  autoComment: string;
  manualComment: string | null;
  detectedAt: string;
  /** ეტაპის რეალური ცვლილება (`changed_at` / `details` ან ეტაპების ისტორია). ავტო-კომენტარიდან არ ივსება. */
  changedAt: string | null;
  newValue: string | null;
  kpiEffect: number;
  status: string;
};

export type StageHistoryEvent = { deal_id: number; created_time: string; stage_id?: string | null };

export type Counts = { c: number; d: number; f: number; h: number; j: number };

export type MetricRow = Counts & {
  key: string;
  name: string;
  kind: "row" | "subtotal" | "total";
  section: "digital" | "other" | "all";
  dPct: number | null;
  fPct: number | null;
  hPct: number | null;
  jPct: number | null;
  /** ციფრულ ჯამზე: `მათ შორის უკუკავშირი: N`. */
  note: string | null;
};

export type JunkRow = {
  key: string;
  name: string;
  stage: string;
  count: number;
  pctOfDigital: number | null;
  kind: "row" | "total";
};

export type KpiSummary = {
  cDig: number;
  cTotal: number;
  d: number;
  f: number;
  h: number;
  jDig: number;
  jTotal: number;
  cShare: number | null;
  dOfC: number | null;
  fOfD: number | null;
  fOfC: number | null;
  hOfF: number | null;
  hOfC: number | null;
  jOfH: number | null;
  jOfC: number | null;
  jShare: number | null;
  /** ნამდვილი დიჯიტალი J (scope-ის მიუხედავად). */
  jDigital: number;
};

export type FunnelStep = { key: string; label: string; value: number; pctOfPrev: number | null };
export type BreakdownRow = { name: string; c: number; d: number; f: number; h: number; j: number };
export type TrendPoint = {
  month: string;
  label: string;
  c: number;
  d: number;
  f: number;
  h: number;
  j: number;
  open: boolean;
  delta: number;
};
export type SharePoint = { month: string; label: string; jDig: number; jTotal: number; share: number | null };

export const QUALITY_KEYS = ["converted", "active", "trash", "hesndi", "other"] as const;
export type QualityKey = (typeof QUALITY_KEYS)[number];
export function qualityLabels(stages?: StageNameMap): Record<QualityKey, string> {
  return {
    converted: "ხელშეკრულება",
    active: "მიმდინარე",
    trash: stageLabel("21", stages),
    hesndi: stageLabel("UC_HESNDI", stages),
    other: "სხვა ჯანქი",
  };
}

export const QUALITY_LABEL: Record<QualityKey, string> = {
  converted: "ხელშეკრულება",
  active: "მიმდინარე",
  trash: "Trash",
  hesndi: "მიიღო ზოგადი ინფორმაცია",
  other: "სხვა ჯანქი",
};
export type QualityRow = { name: string; total: number } & Record<QualityKey, number>;

export type VelocityStats = {
  median: number | null;
  average: number | null;
  businessMedian: number | null;
  n: number;
  negative: number;
  missing: number;
  outliers: number;
};
export type VelocityRow = {
  name: string;
  n: number;
  leadToBooking: VelocityStats;
  bookingToContract: VelocityStats;
  leadToContract: VelocityStats;
};

export type FreezeBadge = { kind: "reconstructed" | "frozen" | "live"; title: string; detail: string | null; note: string | null };
export type DigitalFilter = { project: string; sources: readonly string[]; channel: string };

const TB = 4 * 3600_000;

export function ratio(num: number, den: number): number | null {
  if (!den) return null;
  return num / den;
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function average(values: readonly number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, n) => sum + n, 0) / values.length;
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function flag(value: unknown): boolean {
  return value === true || value === "true" || value === "t" || value === 1 || value === "1";
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value);
  return s.length ? s : null;
}

export function classifySource(sourceId: string | null | undefined, infoChannel: string | null | undefined): DigitalClass {
  const id = (sourceId ?? "").trim();
  const info = (infoChannel ?? "").trim();
  if (DIG_SRC.has(id)) return "digital";
  if (CALL_SRC.has(id) && DIG_IC.has(info)) return "digital";
  if (EXCL_SRC.has(id) || (CALL_SRC.has(id) && EXCL_IC.has(info))) return "excluded";
  if (!id || id === "UNKNOWN") return "unknown";
  return "non_digital";
}

export function classifyInfo(infoChannel: string | null | undefined): DigitalClass {
  if (infoChannel == null || infoChannel.trim() === "") return "unknown";
  const info = infoChannel.trim();
  if (DIG_IC.has(info)) return "digital";
  if (EXCL_IC.has(info)) return "excluded";
  return "non_digital";
}

export function classSourceOf(deal: DigitalDeal): DigitalClass {
  return deal.class_source ?? classifySource(deal.source_id, deal.info_channel);
}

export function classInfoOf(deal: DigitalDeal): DigitalClass {
  return deal.class_info ?? classifyInfo(deal.info_channel);
}

export function formatSourceLabel(sourceId: string | null | undefined, infoChannel: string | null | undefined): string {
  const id = (sourceId ?? "").trim();
  const channel = (infoChannel ?? "").trim() || "უცნობი";
  if (id === "CALLBACK") return "უკუკავშირი";
  if (id === "CALL") return `ზარი [${channel}]`;
  if (id === "1") return `ვიზიტი ოფისში [${channel}]`;
  if (!id || id === "UNKNOWN") return "უცნობი";
  return id;
}

export function isCallbackDeal(deal: DigitalDeal): boolean {
  return (deal.source_id ?? "").trim() === "CALLBACK" || (deal.source_label ?? "").trim() === "უკუკავშირი";
}

export function sourceRowKey(deal: DigitalDeal): string {
  if (isCallbackDeal(deal)) return "უკუკავშირი";
  const label = (deal.source_label ?? "").trim();
  if (label && label !== "UNKNOWN") return label;
  return formatSourceLabel(deal.source_id, deal.info_channel);
}

/** რა ითვლება: ყველა წყარო თუ მხოლოდ დიჯიტალი (GD 17.12.2026 — ნაგულისხმევად ყველა). */
export type DigitalScope = "all" | "digital";

export function inScope(deal: DigitalDeal, scope: DigitalScope, classOf: (deal: DigitalDeal) => DigitalClass = classSourceOf): boolean {
  return scope === "all" || classOf(deal) === "digital";
}

export function callbackLeadCount(deals: readonly DigitalDeal[], scope: DigitalScope = "digital"): number {
  return deals.filter((deal) => isCallbackDeal(deal) && deal.in_c && inScope(deal, scope)).length;
}

export function callbackCallout(count: number): string {
  return `მათ შორის უკუკავშირი: ${count}`;
}

export function channelRowKey(deal: DigitalDeal): string {
  const value = (deal.info_channel ?? "").trim();
  return value || "უცნობი";
}

export function projectKey(deal: DigitalDeal): string {
  const value = (deal.project_raw ?? "").trim();
  return value || "უცნობი";
}

export function makeDigitalDeal(partial: Partial<DigitalDeal> & { deal_id: number }): DigitalDeal {
  return {
    project_raw: null,
    source_id: null,
    source_label: null,
    info_channel: null,
    class_source: null,
    class_info: null,
    stage_id_at_cutoff: null,
    date_create: null,
    contract_date: null,
    t2: null,
    t3: null,
    t4: null,
    t5: null,
    in_c: false,
    in_d_a: false,
    in_f_a: false,
    in_h_a: false,
    in_d_b: false,
    in_f_b: false,
    in_h_b: false,
    in_j: false,
    is_junk: false,
    junk_stage: null,
    ...partial,
  };
}

export function normalizeDeal(row: Record<string, unknown>): DigitalDeal {
  const sourceClass = text(row.class_source);
  const infoClass = text(row.class_info);
  return makeDigitalDeal({
    deal_id: num(row.deal_id),
    project_raw: text(row.project_raw),
    source_id: text(row.source_id),
    source_label: text(row.source_label),
    info_channel: text(row.info_channel),
    class_source: sourceClass === "digital" || sourceClass === "non_digital" || sourceClass === "excluded" || sourceClass === "unknown" ? sourceClass : null,
    class_info: infoClass === "digital" || infoClass === "non_digital" || infoClass === "excluded" || infoClass === "unknown" ? infoClass : null,
    stage_id_at_cutoff: text(row.stage_id_at_cutoff),
    date_create: text(row.date_create),
    contract_date: text(row.contract_date)?.slice(0, 10) ?? null,
    t2: text(row.t2),
    t3: text(row.t3),
    t4: text(row.t4),
    t5: text(row.t5),
    in_c: flag(row.in_c),
    in_d_a: flag(row.in_d_a),
    in_f_a: flag(row.in_f_a),
    in_h_a: flag(row.in_h_a),
    in_d_b: flag(row.in_d_b),
    in_f_b: flag(row.in_f_b),
    in_h_b: flag(row.in_h_b),
    in_j: flag(row.in_j),
    is_junk: flag(row.is_junk),
    junk_stage: text(row.junk_stage),
  });
}

export function normalizeMonthlyKpi(row: Record<string, unknown>): MonthlyKpi {
  const source = String(row.data_source ?? "live");
  return {
    month: String(row.month ?? "").slice(0, 10),
    dataSource: source === "snapshot" ? "snapshot" : "live",
    isReconstructed: flag(row.is_reconstructed),
    deltaCount: num(row.delta_count),
    cTotal: num(row.c_total),
    cDig: num(row.c_dig),
    dADig: num(row.d_a_dig),
    fADig: num(row.f_a_dig),
    hADig: num(row.h_a_dig),
    dBDig: num(row.d_b_dig),
    fBDig: num(row.f_b_dig),
    hBDig: num(row.h_b_dig),
    jTotal: num(row.j_total),
    jDig: num(row.j_dig),
    hATotal: num(row.h_a_total),
    junkDig: num(row.junk_dig),
    trashDig: num(row.trash_dig),
  };
}

export function normalizeDelta(row: Record<string, unknown>): DeltaRow {
  const autoComment = String(row.auto_comment_ka ?? row.auto_comment ?? "");
  const newValue = text(row.new_value);
  return {
    id: num(row.id),
    dealId: num(row.deal_id),
    changeType: String(row.change_type ?? row.delta_type ?? ""),
    metric: String(row.metric ?? ""),
    autoComment,
    manualComment: text(row.manual_comment),
    detectedAt: String(row.detected_at ?? ""),
    changedAt: extractChangeTimestamp({ details: row.details, changedAt: row.changed_at }),
    newValue,
    kpiEffect: num(row.kpi_effect),
    status: String(row.status ?? "new"),
  };
}

function normalizeStamp(raw: string): string | null {
  const value = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const dated = value.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/);
  if (!dated) return null;
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value.replace(" ", "T") : `${dated[1]}T${dated[2]}+04:00`;
  const parsed = Date.parse(zoned);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function firstTimestampInText(value: string | null | undefined): string | null {
  if (!value) return null;
  const iso = value.match(/\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?/);
  if (iso) {
    const stamp = normalizeStamp(iso[0]);
    if (stamp) return stamp;
  }
  const ge = value.match(/\b(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?\b/);
  if (!ge) return null;
  const day = `${ge[3]}-${ge[2]}-${ge[1]}`;
  return ge[4] ? normalizeStamp(`${day}T${ge[4]}:${ge[5]}+04:00`) : day;
}

const CHANGE_TIME_KEYS = ["changed_at", "stage_changed_at", "history_at", "created_time", "created_at"] as const;

function timestampFromDetails(details: unknown): string | null {
  if (details == null || details === "") return null;
  let value: unknown = details;
  if (typeof details === "string") {
    const trimmed = details.trim();
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
    try { value = JSON.parse(trimmed); } catch { return null; }
  }
  if (typeof value === "object" && value && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of CHANGE_TIME_KEYS) {
      const found = firstTimestampInText(text(record[key]));
      if (found) return found;
    }
  }
  return null;
}

/** რეალური `changed_at` ან `details`-ის დროის ველი. `auto_comment_ka` არ იკითხება — იქ ხშირად ხელშეკრულების ან სკანის თარიღია. */
export function extractChangeTimestamp(source: { details?: unknown; changedAt?: unknown }): string | null {
  if (typeof source.changedAt === "string") {
    const direct = firstTimestampInText(source.changedAt);
    if (direct) return direct;
  }
  return timestampFromDetails(source.details);
}

function stageHint(delta: DeltaRow): string | null {
  if (delta.changeType === "CANCELLED") return "30";
  if (!delta.newValue) return null;
  const token = delta.newValue.split(" / ")[0]?.trim() ?? "";
  return token && token !== "—" ? token : null;
}

function pickHistoryTime(delta: DeltaRow, events: readonly StageHistoryEvent[]): string | null {
  const valid = events.filter((event) => event.created_time && Number.isFinite(Date.parse(event.created_time)));
  if (!valid.length) return null;
  const detected = Date.parse(delta.detectedAt);
  const prior = Number.isFinite(detected) ? valid.filter((event) => Date.parse(event.created_time) <= detected + 60_000) : valid;
  if (!prior.length) return null;
  const hint = stageHint(delta);
  const matched = hint ? prior.filter((event) => event.stage_id === hint) : [];
  const pool = matched.length ? matched : prior;
  const sorted = [...pool].sort((a, b) => Date.parse(a.created_time) - Date.parse(b.created_time));
  return sorted[sorted.length - 1]?.created_time ?? null;
}

/** `changedAt` ცარიელია → ივსება ეტაპების ისტორიის `created_time`-ით, თუ სკანირებამდე ჩანს. */
export function withHistoryTimestamps(deltas: readonly DeltaRow[], history: readonly StageHistoryEvent[]): DeltaRow[] {
  const byDeal = new Map<number, StageHistoryEvent[]>();
  for (const event of history) {
    const list = byDeal.get(event.deal_id) ?? [];
    list.push(event);
    byDeal.set(event.deal_id, list);
  }
  return deltas.map((delta) => {
    if (delta.changedAt) return delta;
    const changedAt = pickHistoryTime(delta, byDeal.get(delta.dealId) ?? []);
    return changedAt ? { ...delta, changedAt } : delta;
  });
}

export function assembleMonth(month: string, live: boolean, dealRows: readonly Record<string, unknown>[], header: SnapshotHeader | null): { meta: MonthMeta; deals: DigitalDeal[] } {
  const deals = dealRows.map((row) => normalizeDeal(row));
  const first = dealRows[0];
  const rowSnapshot = !live && first && String(first.data_source ?? "") === "snapshot";
  if (header && !live) {
    return {
      meta: {
        month,
        dataSource: "snapshot",
        isReconstructed: flag(header.is_reconstructed),
        cutoffAt: header.cutoff_at,
        snapshotId: header.id,
        hasSnapshot: true,
      },
      deals,
    };
  }
  if (rowSnapshot) {
    return {
      meta: {
        month,
        dataSource: "snapshot",
        isReconstructed: flag(first.is_reconstructed),
        cutoffAt: text(first.cutoff_at),
        snapshotId: first.snapshot_id == null ? null : num(first.snapshot_id),
        hasSnapshot: true,
      },
      deals,
    };
  }
  return {
    meta: { month, dataSource: "live", isReconstructed: false, cutoffAt: null, snapshotId: null, hasSnapshot: !!header },
    deals,
  };
}

function tbilisiIso(iso: string): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t + TB).toISOString();
}

/** cutoff არის (M+1)-08 00:00 თბილისი. ბეჯი აჩვენებს წინა წუთს — ბოლო ჩათვლილ დღეს. */
export function includedThroughLabel(cutoff: string | null | undefined, withYear = false): string | null {
  if (!cutoff) return null;
  const parsed = Date.parse(cutoff);
  if (!Number.isFinite(parsed)) return null;
  const s = new Date(parsed - 60_000 + TB).toISOString();
  const day = `${s.slice(8, 10)}.${s.slice(5, 7)}`;
  return withYear ? `${day}.${s.slice(0, 4)}` : day;
}

export function tbilisiDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const s = tbilisiIso(iso);
  return s ? s.slice(0, 10) : null;
}

export function freezeBadge(meta: Pick<MonthMeta, "dataSource" | "isReconstructed" | "cutoffAt">): FreezeBadge {
  if (meta.dataSource === "live") return { kind: "live", title: "მიმდინარე (Live)", detail: null, note: null };
  if (meta.isReconstructed) {
    const through = includedThroughLabel(meta.cutoffAt, true);
    return {
      kind: "reconstructed",
      title: "აღდგენილი",
      detail: through ? `${through}-ის ჩათვლით` : null,
      note: RECONSTRUCTED_NOTE,
    };
  }
  const through = includedThroughLabel(meta.cutoffAt);
  return {
    kind: "frozen",
    title: through ? `დაფრიზულია ${through}-ის ჩათვლით` : "დაფრიზულია",
    detail: null,
    note: null,
  };
}

export function monthLabel(month: string): string {
  return georgianMonthLabel(month);
}

export function monthShort(month: string, open = false): string {
  const m = Number(month.slice(5, 7));
  const name = MONTHS_SHORT[m - 1] ?? month.slice(5, 7);
  return open ? `${name} · ღია` : name;
}

export function listDigitalMonths(now = new Date()): string[] {
  return listMonthKeys(now, EARLIEST_DATA_MONTH).map((month) => `${month}-01`);
}

export function defaultDigitalMonth(rows: readonly { month: string; dataSource: string }[], now = new Date()): string {
  const snapshots = rows.map((row) => row.month.slice(0, 10)).filter((month, i) => rows[i].dataSource === "snapshot" && month).sort();
  if (snapshots.length) return snapshots[snapshots.length - 1];
  const months = listDigitalMonths(now);
  return months[months.length - 1] ?? "2026-01-01";
}

export function canOpenDigitalSales(profile: AccessProfile | null | undefined): boolean {
  return canSeeModule(profile, REPORT_MODULE.digital_sales) && canSeeReport(profile, DIGITAL_SALES_REPORT);
}

export function canCommentDigitalDelta(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isProtectedSuperAdmin(profile.email)) return true;
  if (profile.active === false) return false;
  const role = normalizeRole(profile.role);
  return role === "super_admin" || role === "executive" || role === "department_head";
}

export function canRefreezeDigital(profile: AccessProfile | null | undefined): boolean {
  if (!profile) return false;
  if (isProtectedSuperAdmin(profile.email)) return true;
  if (profile.active === false) return false;
  return normalizeRole(profile.role) === "super_admin";
}

export function deltaBanner(deltas: readonly { changeType: string }[]): { show: boolean; text: string } {
  if (!deltas.length) return { show: false, text: "" };
  const counts = new Map<string, number>();
  for (const row of deltas) counts.set(row.changeType, (counts.get(row.changeType) ?? 0) + 1);
  const bits = [...counts.entries()].map(([type, n]) => `${n} ${DELTA_TYPE_LABEL[type] ?? type}`);
  return {
    show: true,
    text: `${deltas.length} გარიგება შეიცვალა 7 რიცხვის გაყინვის შემდეგ: ${bits.join(", ")}.`,
  };
}

function emptyCounts(): Counts {
  return { c: 0, d: 0, f: 0, h: 0, j: 0 };
}

/** Trash-ში მყოფი გარიგება (გაყინვის / მიმდინარე ეტაპით) D / F / H-ში არ ითვლება; C-ში და ჯანქის ბლოკში რჩება. */
export function isTrashDeal(deal: DigitalDeal): boolean {
  return isTrashStage(deal.junk_stage) || isTrashStage(deal.stage_id_at_cutoff);
}

function rawModeOn(deal: DigitalDeal, mode: DigitalMode): { d: boolean; f: boolean; h: boolean } {
  if (mode === "B") return { d: deal.in_d_b, f: deal.in_f_b, h: deal.in_h_b };
  return { d: deal.in_d_a, f: deal.in_f_a, h: deal.in_h_a };
}

function modeOn(deal: DigitalDeal, mode: DigitalMode): { d: boolean; f: boolean; h: boolean } {
  if (isTrashDeal(deal)) return { d: false, f: false, h: false };
  return rawModeOn(deal, mode);
}

/** რამდენი Trash გარიგება ამოვარდა D / F / H-დან (ქვეხაზისთვის „Trash-ის გამო არ ჩაითვალა“). */
export function trashDropped(deals: readonly DigitalDeal[], mode: DigitalMode, scope: DigitalScope = "all"): { d: number; f: number; h: number } {
  const out = { d: 0, f: 0, h: 0 };
  for (const deal of deals) {
    if (!isTrashDeal(deal) || !inScope(deal, scope)) continue;
    const on = rawModeOn(deal, mode);
    if (on.d) out.d += 1;
    if (on.f) out.f += 1;
    if (on.h) out.h += 1;
  }
  return out;
}

function addCounts(target: Counts, deal: DigitalDeal, mode: DigitalMode) {
  const on = modeOn(deal, mode);
  if (deal.in_c) target.c += 1;
  if (on.d) target.d += 1;
  if (on.f) target.f += 1;
  if (on.h) target.h += 1;
  if (deal.in_j) target.j += 1;
}

function addAll(rows: readonly Counts[]): Counts {
  return rows.reduce((acc, row) => ({
    c: acc.c + row.c, d: acc.d + row.d, f: acc.f + row.f, h: acc.h + row.h, j: acc.j + row.j,
  }), emptyCounts());
}

/** ცხრილის %: D% = D/C, F% = F/D, H% = H/D, J% = J/D (Excel-ის მნიშვნელი D, D% კი ლიდებიდან). */
function withPct(counts: Counts): Pick<MetricRow, "dPct" | "fPct" | "hPct" | "jPct"> {
  return {
    dPct: ratio(counts.d, counts.c),
    fPct: ratio(counts.f, counts.d),
    hPct: ratio(counts.h, counts.d),
    jPct: ratio(counts.j, counts.d),
  };
}

function metricRow(key: string, name: string, kind: MetricRow["kind"], section: MetricRow["section"], counts: Counts, note: string | null = null): MetricRow {
  return { key, name, kind, section, ...counts, ...withPct(counts), note };
}

export function applyDigitalFilters(deals: readonly DigitalDeal[], filter: DigitalFilter): DigitalDeal[] {
  return deals.filter((deal) => {
    if (filter.project && projectKey(deal) !== filter.project) return false;
    if (filter.sources.length && !filter.sources.includes(sourceRowKey(deal))) return false;
    if (filter.channel && channelRowKey(deal) !== filter.channel) return false;
    return true;
  });
}

export function filterOptions(deals: readonly DigitalDeal[]): { projects: string[]; sources: { key: string; count: number }[]; channels: string[] } {
  const projects = new Set<string>();
  const sources = new Map<string, number>();
  const channels = new Set<string>();
  for (const deal of deals) {
    projects.add(projectKey(deal));
    const source = sourceRowKey(deal);
    sources.set(source, (sources.get(source) ?? 0) + 1);
    channels.add(channelRowKey(deal));
  }
  return {
    projects: [...projects].sort((a, b) => a.localeCompare(b, "ka")),
    sources: [...sources.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => a.key.localeCompare(b.key, "ka")),
    channels: [...channels].sort((a, b) => a.localeCompare(b, "ka")),
  };
}

export function buildKpis(deals: readonly DigitalDeal[], mode: DigitalMode, scope: DigitalScope = "digital"): KpiSummary {
  const all = emptyCounts();
  const dig = emptyCounts();
  let jDigital = 0;
  for (const deal of deals) {
    addCounts(all, deal, mode);
    if (inScope(deal, scope)) addCounts(dig, deal, mode);
    if (deal.in_j && classSourceOf(deal) === "digital") jDigital += 1;
  }
  return {
    cDig: dig.c,
    cTotal: all.c,
    d: dig.d,
    f: dig.f,
    h: dig.h,
    jDig: dig.j,
    jTotal: all.j,
    cShare: ratio(dig.c, all.c),
    dOfC: ratio(dig.d, dig.c),
    fOfD: ratio(dig.f, dig.d),
    fOfC: ratio(dig.f, dig.c),
    hOfF: ratio(dig.h, dig.f),
    hOfC: ratio(dig.h, dig.c),
    jOfH: ratio(dig.j, dig.h),
    jOfC: ratio(dig.j, dig.c),
    // წილი ყოველთვის ნამდვილი დიჯიტალი / სულ, scope-ის მიუხედავად
    jShare: ratio(jDigital, all.j),
    jDigital,
  };
}

function buildCut(deals: readonly DigitalDeal[], mode: DigitalMode, cut: Cut, subtotalName: string): MetricRow[] {
  const classOf = cut === "source" ? classSourceOf : classInfoOf;
  const keyOf = cut === "source" ? sourceRowKey : channelRowKey;
  const groups = new Map<string, { name: string; section: "digital" | "other"; counts: Counts }>();
  for (const deal of deals) {
    const section = classOf(deal) === "digital" ? "digital" : "other";
    const name = keyOf(deal);
    const key = `${section}::${name}`;
    let group = groups.get(key);
    if (!group) {
      group = { name, section, counts: emptyCounts() };
      groups.set(key, group);
    }
    addCounts(group.counts, deal, mode);
  }
  const byC = (a: { counts: Counts; name: string }, b: { counts: Counts; name: string }) => b.counts.c - a.counts.c || a.name.localeCompare(b.name, "ka");
  const digital = [...groups.values()].filter((group) => group.section === "digital").sort(byC);
  const other = [...groups.values()].filter((group) => group.section === "other").sort(byC);
  const digitalCounts = addAll(digital.map((group) => group.counts));
  const totalCounts = addAll([...digital, ...other].map((group) => group.counts));
  return [
    ...digital.map((group) => metricRow(`d:${group.name}`, group.name, "row", "digital", group.counts)),
    metricRow("subtotal", subtotalName, "subtotal", "digital", digitalCounts),
    ...other.map((group) => metricRow(`o:${group.name}`, group.name, "row", "other", group.counts)),
    metricRow("total", "სრული ჯამი", "total", "all", totalCounts),
  ];
}

// ------------------------------------------------------------------ პროექტები: დიჯიტალი / არა-დიჯიტალი

export type SplitStage = "c" | "h" | "j";
export const SPLIT_STAGE_LABEL: Record<SplitStage, string> = { c: "ლიდები (C)", h: "ჯავშანი (H)", j: "ხელშეკრულება (J)" };
export const ALL_PROJECT_LABEL = "All project (ყველა პროექტი)";
export type SplitCounts = { digital: number; nonDigital: number; other: number };
export type ProjectSplitRow = {
  project: string;
  /** „All project“, პროექტის გარეშე ან რამდენიმე პროექტი — ცხრილის ბოლოში, ნაცრისფრად. */
  generic: boolean;
  total: number;
  source: SplitCounts;
  info: SplitCounts;
};

/** პროექტი ჭრილისთვის: brand.ts-ის ნორმალიზება; „ALL PROJECT“ ცალკე ჯგუფია, არა „პროექტის გარეშე“. */
export function splitProjectOf(deal: DigitalDeal): { project: string; generic: boolean } {
  const project = normalizeProject(deal.project_raw);
  if (project === NO_PROJECT && /\bALL\s+PROJECTS?\b/i.test(deal.project_raw ?? "")) return { project: ALL_PROJECT_LABEL, generic: true };
  return { project, generic: project === NO_PROJECT || project === MULTI_PROJECT };
}

function stageOn(deal: DigitalDeal, mode: DigitalMode, stage: SplitStage): boolean {
  if (stage === "c") return deal.in_c;
  if (stage === "j") return deal.in_j;
  return modeOn(deal, mode).h;
}

function addSplit(target: SplitCounts, cls: DigitalClass) {
  if (cls === "digital") target.digital += 1;
  else if (cls === "non_digital") target.nonDigital += 1;
  else target.other += 1;
}

/**
 * თითო პროექტზე: რამდენი გარიგება (არჩეულ ეტაპზე) არის დიჯიტალი / არა-დიჯიტალი წყაროთი და არხით.
 * other = გამორიცხული ან უცნობი (არხის ჭრილში — ძირითადად ცარიელი „რა არხით გაიგო“).
 * დალაგება: ჯერ ნამდვილი პროექტები რაოდენობით, ბოლოს All project / პროექტის გარეშე / რამდენიმე პროექტი.
 */
export function projectSplit(deals: readonly DigitalDeal[], mode: DigitalMode, stage: SplitStage): ProjectSplitRow[] {
  const map = new Map<string, ProjectSplitRow>();
  for (const deal of deals) {
    if (!stageOn(deal, mode, stage)) continue;
    const { project, generic } = splitProjectOf(deal);
    let row = map.get(project);
    if (!row) {
      row = { project, generic, total: 0, source: { digital: 0, nonDigital: 0, other: 0 }, info: { digital: 0, nonDigital: 0, other: 0 } };
      map.set(project, row);
    }
    row.total += 1;
    addSplit(row.source, classSourceOf(deal));
    addSplit(row.info, classInfoOf(deal));
  }
  const rank = (row: ProjectSplitRow) => (!row.generic ? 0 : row.project === ALL_PROJECT_LABEL ? 1 : row.project === MULTI_PROJECT ? 2 : 3);
  return [...map.values()].sort((a, b) => rank(a) - rank(b) || b.total - a.total || a.project.localeCompare(b.project, "ka"));
}

/** დიჯიტალის წილი ცნობილ კლასიფიკაციაში: digital / (digital + nonDigital). უცნობი მნიშვნელში არ შედის. */
export function digitalShare(c: SplitCounts): number | null {
  return ratio(c.digital, c.digital + c.nonDigital);
}

export function splitTotals(rows: readonly ProjectSplitRow[]): { total: number; source: SplitCounts; info: SplitCounts } {
  const sum = (key: "source" | "info") => rows.reduce((acc, row) => ({
    digital: acc.digital + row[key].digital, nonDigital: acc.nonDigital + row[key].nonDigital, other: acc.other + row[key].other,
  }), { digital: 0, nonDigital: 0, other: 0 });
  return { total: rows.reduce((s, row) => s + row.total, 0), source: sum("source"), info: sum("info") };
}

/** მოკლე დასკვნა: საერთო წილი და ყველაზე მაღალი / დაბალი წილის პროექტი (მინიმუმ minN გარიგებით). */
export function splitInsight(rows: readonly ProjectSplitRow[], cut: "source" | "info", minN = 5): { share: number | null; top: { project: string; share: number; n: number } | null; bottom: { project: string; share: number; n: number } | null } {
  const totals = splitTotals(rows);
  const ranked = rows
    .filter((row) => !row.generic && row[cut].digital + row[cut].nonDigital >= minN)
    .map((row) => ({ project: row.project, share: digitalShare(row[cut]) ?? 0, n: row[cut].digital + row[cut].nonDigital }))
    .sort((a, b) => b.share - a.share || b.n - a.n);
  return {
    share: digitalShare(totals[cut]),
    top: ranked[0] ?? null,
    bottom: ranked.length > 1 ? ranked[ranked.length - 1] : null,
  };
}

export function buildSourceBlock(deals: readonly DigitalDeal[], mode: DigitalMode): MetricRow[] {
  const note = callbackCallout(callbackLeadCount(deals, "digital"));
  return buildCut(deals, mode, "source", "დიჯიტალ წყაროების ჯამი").map((row) => row.kind === "subtotal" ? { ...row, note } : row);
}

export function buildChannelBlock(deals: readonly DigitalDeal[], mode: DigitalMode): MetricRow[] {
  return buildCut(deals, mode, "info", "დიჯიტალ არხების ჯამი");
}

export function stageLabel(stage: string | null | undefined, stages?: StageNameMap): string {
  const id = (stage ?? "").trim();
  if (!id) return "სხვა";
  const live = (stages?.[id] ?? "").trim();
  if (live && live !== id) return live;
  return (JUNK_STAGE_LABELS[id] ?? "").trim() || "უცნობი ეტაპი";
}

export function junkStageLabel(stage: string | null | undefined, stages?: StageNameMap): string {
  return stageLabel(stage, stages);
}

export function buildJunkBlock(deals: readonly DigitalDeal[], stages?: StageNameMap, scope: DigitalScope = "digital"): JunkRow[] {
  const digitalLeads = deals.filter((deal) => inScope(deal, scope) && deal.in_c);
  const junk = digitalLeads.filter((deal) => deal.is_junk);
  const groups = new Map<string, { stages: string[]; count: number }>();
  for (const deal of junk) {
    const stage = (deal.junk_stage ?? "").trim() || "სხვა";
    const name = stageLabel(stage, stages);
    const group = groups.get(name) ?? { stages: [], count: 0 };
    if (!group.stages.includes(stage)) group.stages.push(stage);
    group.count += 1;
    groups.set(name, group);
  }
  const rows = [...groups.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], "ka"))
    .map(([name, group]) => ({
      key: name,
      name,
      stage: group.stages.join(","),
      count: group.count,
      pctOfDigital: ratio(group.count, digitalLeads.length),
      kind: "row" as const,
    }));
  const total = junk.length;
  return [
    ...rows,
    { key: "total", name: "სრული ჯამი", stage: "", count: total, pctOfDigital: ratio(total, digitalLeads.length), kind: "total" },
  ];
}

const FUNNEL_STAGES: { key: string; label: string }[] = [
  { key: "c", label: "ლიდი (C)" },
  { key: "d", label: "დაინტერესებული (D)" },
  { key: "f", label: "აქტიური (F)" },
  { key: "h", label: "დაჯავშნა (H)" },
  { key: "j", label: "ხელშეკრულება (J)" },
];

function digitalCounts(deals: readonly DigitalDeal[], mode: DigitalMode, cut: Cut, scope: DigitalScope): Counts {
  const classOf = cut === "source" ? classSourceOf : classInfoOf;
  const counts = emptyCounts();
  for (const deal of deals) if (inScope(deal, scope, classOf)) addCounts(counts, deal, mode);
  return counts;
}

export function funnelChart(deals: readonly DigitalDeal[], mode: DigitalMode, cut: Cut = "source", scope: DigitalScope = "digital"): FunnelStep[] {
  const counts = digitalCounts(deals, mode, cut, scope);
  const values = [counts.c, counts.d, counts.f, counts.h, counts.j];
  return FUNNEL_STAGES.map((stage, index) => ({
    ...stage,
    value: values[index],
    pctOfPrev: index === 0 ? null : ratio(values[index], values[index - 1]),
  }));
}

export function funnelBreakdown(deals: readonly DigitalDeal[], mode: DigitalMode, cut: Cut, limit = 8, scope: DigitalScope = "digital"): BreakdownRow[] {
  const rows = (cut === "source" ? buildSourceBlock(deals, mode) : buildChannelBlock(deals, mode))
    .filter((row) => row.kind === "row" && (scope === "all" || row.section === "digital"))
    .sort((a, b) => scope === "all" ? b.c - a.c || a.name.localeCompare(b.name, "ka") : 0);
  return rows.slice(0, limit).map((row) => ({ name: row.name, c: row.c, d: row.d, f: row.f, h: row.h, j: row.j }));
}

/** scope „all“ + allRows → ყველა წყარო; სხვა შემთხვევაში დიჯიტალი (როგორც აქამდე). */
export function trendChart(rows: readonly MonthlyKpi[], mode: DigitalMode, scope: DigitalScope = "digital", allRows: readonly MonthlyKpiAll[] | null = null): TrendPoint[] {
  const allBy = scope === "all" && allRows ? new Map(allRows.map((row) => [row.month.slice(0, 10), row])) : null;
  return [...rows].sort((a, b) => a.month.localeCompare(b.month)).map((row) => {
    const all = allBy?.get(row.month.slice(0, 10));
    if (all) {
      return {
        month: row.month,
        label: monthShort(row.month, row.dataSource === "live"),
        c: all.c,
        d: mode === "B" ? all.dB : all.dA,
        f: mode === "B" ? all.fB : all.fA,
        h: mode === "B" ? all.hB : all.hA,
        j: all.j,
        open: row.dataSource === "live",
        delta: row.deltaCount,
      };
    }
    return {
      month: row.month,
      label: monthShort(row.month, row.dataSource === "live"),
      c: row.cDig,
      d: mode === "B" ? row.dBDig : row.dADig,
      f: mode === "B" ? row.fBDig : row.fADig,
      h: mode === "B" ? row.hBDig : row.hADig,
      j: row.jDig,
      open: row.dataSource === "live",
      delta: row.deltaCount,
    };
  });
}

export function shareChart(rows: readonly MonthlyKpi[]): SharePoint[] {
  return [...rows].sort((a, b) => a.month.localeCompare(b.month)).map((row) => ({
    month: row.month,
    label: monthShort(row.month, row.dataSource === "live"),
    jDig: row.jDig,
    jTotal: row.jTotal,
    share: ratio(row.jDig, row.jTotal),
  }));
}

export function qualityOf(deal: DigitalDeal, scope: DigitalScope = "digital"): QualityKey | null {
  if (!inScope(deal, scope) || !deal.in_c) return null;
  if (deal.in_j) return "converted";
  if (deal.junk_stage === "21") return "trash";
  if (deal.junk_stage === "UC_HESNDI") return "hesndi";
  if (deal.is_junk) return "other";
  return "active";
}

export function qualityChart(deals: readonly DigitalDeal[], limit = 8, scope: DigitalScope = "digital"): QualityRow[] {
  const groups = new Map<string, QualityRow>();
  for (const deal of deals) {
    const bucket = qualityOf(deal, scope);
    if (!bucket) continue;
    const name = sourceRowKey(deal);
    let row = groups.get(name);
    if (!row) {
      row = { name, total: 0, converted: 0, active: 0, trash: 0, hesndi: 0, other: 0 };
      groups.set(name, row);
    }
    row[bucket] += 1;
    row.total += 1;
  }
  const sorted = [...groups.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ka"));
  const top = sorted.slice(0, limit);
  const rest = sorted.slice(limit);
  if (!rest.length) return top;
  const other: QualityRow = { name: "სხვა წყარო", total: 0, converted: 0, active: 0, trash: 0, hesndi: 0, other: 0 };
  for (const row of rest) {
    other.total += row.total;
    for (const key of QUALITY_KEYS) other[key] += row[key];
  }
  return [...top, other];
}

export function qualityPercents(row: QualityRow): Record<QualityKey, number> {
  const out = { converted: 0, active: 0, trash: 0, hesndi: 0, other: 0 };
  if (!row.total) return out;
  for (const key of QUALITY_KEYS) out[key] = (row[key] / row.total) * 100;
  return out;
}

function daySpan(fromDay: string, toDay: string): number | null {
  const from = Date.parse(`${fromDay}T00:00:00Z`);
  const to = Date.parse(`${toDay}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round((to - from) / 86400000);
}

/** სამუშაო დღეები from-ის შემდეგ to-ის ჩათვლით (ორშ–პარ, დღესასწაულების გარეშე). */
export function weekdaySpan(fromDay: string, toDay: string): number | null {
  const span = daySpan(fromDay, toDay);
  if (span === null || span < 0) return null;
  if (span === 0) return 0;
  let count = 0;
  const cursor = new Date(`${fromDay}T00:00:00Z`);
  for (let i = 0; i < span; i++) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

type Span = { value: number | null; business: number | null };

function stampSpan(fromIso: string | null, toIso: string | null): Span {
  if (!fromIso || !toIso) return { value: null, business: null };
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { value: null, business: null };
  return { value: (to - from) / 86400000, business: null };
}

function dateSpan(fromDay: string | null, toDay: string | null): Span {
  if (!fromDay || !toDay) return { value: null, business: null };
  return { value: daySpan(fromDay, toDay), business: weekdaySpan(fromDay, toDay) };
}

export function velocitySample(deal: DigitalDeal): { leadToBooking: Span; bookingToContract: Span; leadToContract: Span } {
  const createdDay = tbilisiDay(deal.date_create);
  const bookDay = tbilisiDay(deal.t4);
  const leadToBooking = stampSpan(deal.date_create, deal.t4);
  const bookingToContract = deal.t4 ? dateSpan(bookDay, deal.contract_date) : { value: null, business: null };
  const leadToContract = dateSpan(createdDay, deal.contract_date);
  return { leadToBooking, bookingToContract, leadToContract };
}

function statsOf(samples: readonly Span[]): VelocityStats {
  const usable: number[] = [];
  const business: number[] = [];
  let negative = 0;
  let missing = 0;
  let outliers = 0;
  for (const sample of samples) {
    if (sample.value === null || !Number.isFinite(sample.value)) {
      missing += 1;
      continue;
    }
    if (sample.value < 0) {
      negative += 1;
      continue;
    }
    usable.push(sample.value);
    if (sample.business !== null && sample.business >= 0) business.push(sample.business);
    if (sample.value > OUTLIER_DAYS) outliers += 1;
  }
  return {
    median: median(usable),
    average: average(usable),
    businessMedian: median(business),
    n: usable.length,
    negative,
    missing,
    outliers,
  };
}

export function velocityChart(deals: readonly DigitalDeal[], by: "channel" | "project", scope: DigitalScope = "digital"): VelocityRow[] {
  const sold = deals.filter((deal) => deal.in_j && inScope(deal, scope));
  const groups = new Map<string, DigitalDeal[]>();
  for (const deal of sold) {
    const name = by === "project" ? projectKey(deal) : channelRowKey(deal);
    const list = groups.get(name) ?? [];
    list.push(deal);
    groups.set(name, list);
  }
  return [...groups.entries()]
    .map(([name, rows]) => {
      const samples = rows.map(velocitySample);
      return {
        name,
        n: rows.length,
        leadToBooking: statsOf(samples.map((sample) => sample.leadToBooking)),
        bookingToContract: statsOf(samples.map((sample) => sample.bookingToContract)),
        leadToContract: statsOf(samples.map((sample) => sample.leadToContract)),
      };
    })
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ka"));
}

function pctCell(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

export function metricSheet(rows: readonly MetricRow[]): (string | number | null)[][] {
  const head = ["სახელი", "ლიდები (C)", "დაინტერესებული (D)", "D%", "აქტიური (F)", "F%", "დაჯავშნა (H)", "H%", "ხელშეკრულება (J)", "J%"];
  return [head, ...rows.map((row) => [row.note ? `${row.name} (${row.note})` : row.name, row.c, row.d, pctCell(row.dPct), row.f, pctCell(row.fPct), row.h, pctCell(row.hPct), row.j, pctCell(row.jPct)])];
}

export function junkSheet(rows: readonly JunkRow[]): (string | number | null)[][] {
  return [["ეტაპი", "რაოდენობა", "% დიჯიტალ ლიდებიდან"], ...rows.map((row) => [row.name, row.count, pctCell(row.pctOfDigital)])];
}

export function demoNovemberDeals(): DigitalDeal[] {
  const base = (partial: Partial<DigitalDeal> & { deal_id: number }): DigitalDeal => makeDigitalDeal({
    project_raw: "HISNI",
    date_create: "2026-11-02T08:00:00+04:00",
    in_c: true,
    ...partial,
  });
  return [
    base({ deal_id: 1, source_id: "UC_N44GW4", source_label: "Fb leads", info_channel: "FB", in_d_a: true, in_f_a: true, in_h_a: true, in_d_b: true, in_f_b: true, in_h_b: true, in_j: true, t4: "2026-11-02T08:00:00+04:00", contract_date: "2026-11-04" }),
    base({ deal_id: 2, source_id: "CALLBACK", source_label: "უკუკავშირი", info_channel: "FB", in_d_a: true, in_f_a: true, in_d_b: false, in_f_b: false, is_junk: true, junk_stage: "21" }),
    base({ deal_id: 3, source_id: "CALL", source_label: "ზარი [FB]", info_channel: "FB", in_d_a: true, in_f_a: true, in_h_a: true, in_f_b: true, in_h_b: true, t4: "2026-11-05T10:00:00+04:00", contract_date: null }),
    base({ deal_id: 4, source_id: "UC_639V7Z", source_label: "ბროკერი", info_channel: "FB", in_j: true, contract_date: "2026-11-20", t4: "2026-11-18T10:00:00+04:00" }),
    base({ deal_id: 5, source_id: "", source_label: null, info_channel: null, in_c: true, is_junk: true, junk_stage: "UC_HESNDI" }),
    base({ deal_id: 6, source_id: "14", source_label: "Solo", info_channel: "Solo", in_c: true }),
    base({ deal_id: 7, source_id: "21", source_label: "WhatsApp", info_channel: "ვებ-გვერდი", project_raw: "GARDANI", in_d_a: true, is_junk: true, junk_stage: "1" }),
    base({ deal_id: 8, source_id: "WEBFORM", source_label: "CRM ფორმა", info_channel: "ვებ-გვერდი", in_d_a: true, in_f_a: true, in_f_b: true, stage_id_at_cutoff: "UC_71FU45" }),
  ];
}

export function demoMonthlyKpis(now = new Date()): MonthlyKpi[] {
  const novA = buildKpis(demoNovemberDeals(), "A");
  const novB = buildKpis(demoNovemberDeals(), "B");
  const current = currentMonthKey(now);
  return listDigitalMonths(now).map((month) => {
    const live = month.slice(0, 7) === current;
    const nov = month === "2026-11-01";
    return {
      month,
      dataSource: live ? "live" : "snapshot",
      isReconstructed: !live,
      deltaCount: nov ? 1 : 0,
      cTotal: nov ? novA.cTotal : live ? 4 : 2,
      cDig: nov ? novA.cDig : live ? 2 : 1,
      dADig: nov ? novA.d : 0,
      fADig: nov ? novA.f : 0,
      hADig: nov ? novA.h : 0,
      dBDig: nov ? novB.d : 0,
      fBDig: nov ? novB.f : 0,
      hBDig: nov ? novB.h : 0,
      jTotal: nov ? novA.jTotal : 0,
      jDig: nov ? novA.jDig : 0,
      hATotal: nov ? novA.h : 0,
      junkDig: nov ? demoNovemberDeals().filter((deal) => deal.in_c && deal.is_junk && classSourceOf(deal) === "digital").length : 0,
      trashDig: nov ? 1 : 0,
    };
  });
}

export function demoMonthPayload(month: string, live: boolean): { meta: MonthMeta; deals: DigitalDeal[] } {
  const header: SnapshotHeader | null = month < "2026-12-01"
    ? { id: 1, is_reconstructed: true, cutoff_at: month === "2026-11-01" ? "2026-12-07T20:00:00Z" : "2026-12-07T20:00:00Z" }
    : null;
  const deals = month === "2026-11-01" || month === "2026-12-01" ? demoNovemberDeals() : [];
  return assembleMonth(month, live || !header, deals.map((deal) => ({ ...deal })), header);
}

export function demoDeltas(month: string): DeltaRow[] {
  if (month !== "2026-11-01") return [];
  return [normalizeDelta({
    id: 79,
    deal_id: 93544,
    change_type: "CANCELLED",
    metric: "J",
    auto_comment_ka: "გარიგება #93544 გაუქმდა გაყინვის შემდეგ (ეტაპი 30); 2026-11-ის J მცირდება 1-ით.",
    manual_comment: null,
    detected_at: "2026-12-12T18:30:00Z",
    kpi_effect: -1,
    status: "new",
  })];
}

export function demoStageHistory(month: string): StageHistoryEvent[] {
  if (month !== "2026-11-01") return [];
  return [
    { deal_id: 93544, stage_id: "UC_41XZPE", created_time: "2026-11-25T08:00:00Z" },
    { deal_id: 93544, stage_id: "30", created_time: "2026-12-11T09:26:00Z" },
  ];
}
