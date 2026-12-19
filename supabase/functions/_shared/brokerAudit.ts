// IT & CRM → ბროკერების მიკუთვნების აუდიტი. წმინდა ფუნქციები: იყენებს bitrix-sync (action "brokers") და vitest.
// Bitrix24-დან მხოლოდ კითხვა: ბროკერების ორი სია (საბროკერო კომპანიები, ბროკერები) და ბროკერზე მიბმული
// დილების კონტაქტების შექმნის თარიღი + წყარო. პირადი / საიდენტიფიკაციო ნომერი ბაზაში არ ინახება —
// მხოლოდ მარილიანი ჰეში (დუბლიკატების გასაერთიანებლად) და ბოლო 4 ციფრი.
import { listValue } from "./payments.ts";

/** Bitrix-ის ველები (crm_quality_fields, 19.12.2026). */
export const BROKER_FIELDS = {
  dealCompany: "UF_CRM_1728566317", // საბროკერო კომპანია (სიის ელემენტი)
  dealBroker: "UF_CRM_1728567050", // ბროკერები (სიის ელემენტი)
  dealBrokerText: "UF_CRM_1720420850400", // საბროკერო კომპანიის დასახელება/ბროკერი (ტექსტი)
  dealPct: "UF_CRM_1734029348360", // ბროკერისთვის გადასახდელი %
  contactCompany: "UF_CRM_1730535258",
  contactBroker: "UF_CRM_1730535288",
} as const;

/** ბროკერული წყაროები (bx_sources): 15 საბროკერო კომპანია, UC_28GHC5 ბროკერი. */
export const BROKER_SOURCE_IDS = ["15", "UC_28GHC5"] as const;

/** სრული გადაკითხვა დღეში ერთხელ. */
export const BROKER_EVERY_HOURS = 20;
export function brokerDue(doneAt: string | null | undefined, now = Date.now()): boolean {
  if (!doneAt) return true;
  const t = Date.parse(doneAt);
  return !Number.isFinite(t) || now - t >= BROKER_EVERY_HOURS * 3_600_000;
}

export type BrokerKind = "company" | "broker";
export type ListFieldDef = { NAME?: string; TYPE?: string; DISPLAY_VALUES_FORM?: Record<string, string> | null };

/** iblock_element ველის settings → { IBLOCK_TYPE_ID, IBLOCK_ID } ან null. */
export function iblockOf(def: { settings?: Record<string, unknown> | null } | undefined): { IBLOCK_TYPE_ID: string; IBLOCK_ID: number } | null {
  const s = def?.settings ?? null;
  const id = Number(s?.IBLOCK_ID ?? 0);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const type = String(s?.IBLOCK_TYPE_ID ?? "").trim() || "lists";
  return { IBLOCK_TYPE_ID: type, IBLOCK_ID: id };
}

/** სიის თვისებების როლები სათაურით (ქართული / ინგლისური). */
const ROLE_RULES: [Role, RegExp][] = [
  ["contract", /(ხელშეკრულ\S*\s*(ის\s*)?ტიპ|კონტრაქტ\S*\s*ტიპ|contract\s*type|ხელშეკრულების\s*პირობ)/i],
  ["rate", /(%|პროცენტ|საკომისი|commission|rate)/i],
  ["taxid", /(პირადი|იდენტიფიკ|ინდეტიფიკ|ინდენტიფიკ|ს\/კ|პ\/ნ|tax\s*id|personal\s*id|id\s*number|საგადასახადო)/i],
];
export type Role = "contract" | "rate" | "taxid";
/** ბაზაში ინახება მხოლოდ ეს თვისებები (ხელშეკრულების ტიპი, %, დღგ). დანარჩენი — ნომრები, ტელეფონი, ანგარიში,
 *  საკონტაქტო პირი, ფაილები — არ ინახება. */
const KEEP_LABEL = /(ხელშეკრულ\S*\s*(ის\s*)?ტიპ|contract\s*type|%|პროცენტ|დღგ|vat)/i;

export function roleOf(label: string): Role | null {
  for (const [role, re] of ROLE_RULES) if (re.test(label)) return role;
  return null;
}

/** ტექსტიდან პროცენტი: "Standard 3%" → 0.03, "4,5 %" → 0.045, "5" (rate ველში) → 0.05. */
export function parseRate(v: unknown, bare = false): number | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const m = s.match(/(\d+(?:[.,]\d+)?)\s*%/) ?? (bare ? s.match(/^(\d+(?:[.,]\d+)?)$/) : null);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n >= 50) return null;
  return Math.round(n * 1000) / 100000;
}

export function digitsOnly(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.length >= 5 ? d : null;
}

/** „ტესტ“ / test ჩანაწერი. */
export function isTestName(name: string | null | undefined): boolean {
  return /(^|[^a-zა-ჰ])(test|ტესტ)/i.test(String(name ?? ""));
}

/** სახელის გასაღები დუბლიკატებისთვის: რეგისტრი, სივრცეები და პუნქტუაცია არ ითვლება, სიტყვების რიგი — არც. */
export function brokerNameKey(name: string | null | undefined): string | null {
  const words = String(name ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return words.sort().join(" ");
}

export type BrokerElementRow = {
  id: number;
  iblock_id: number;
  kind: BrokerKind;
  name: string | null;
  active: boolean;
  contract_type: string | null;
  rate: number | null;
  id_h: string | null; // ჰეში — ჰეშირებას sync აკეთებს, აქ ბრუნდება ნორმალიზებული ციფრები
  id_tail: string | null;
  name_key: string | null;
  props: Record<string, string>;
  run_at: string;
};

/** lists.element.get ელემენტი → სტრიქონი. taxDigits = ნორმალიზებული ნომერი (sync-ი ჰეშავს და აქ არ ინახება). */
export function brokerElementRow(
  el: Record<string, unknown>, defs: Record<string, ListFieldDef>, kind: BrokerKind, iblockId: number, runAt: string,
): BrokerElementRow & { taxDigits: string | null } {
  const props: Record<string, string> = {};
  let contract: string | null = null;
  let rate: number | null = null;
  let tax: string | null = null;
  for (const [code, def] of Object.entries(defs)) {
    if (!code.startsWith("PROPERTY_")) continue;
    const label = String(def?.NAME ?? code).trim();
    const raw = listValue(el[code]);
    if (raw === null) continue;
    const text = def?.DISPLAY_VALUES_FORM?.[raw] ?? raw;
    const role = roleOf(label);
    if (role === "taxid" && !tax) tax = digitsOnly(text);
    if (role === "contract" && !contract) contract = text;
    if (role === "rate" && rate === null) rate = parseRate(text, true);
    if (KEEP_LABEL.test(label) && role !== "taxid") props[label] = text.slice(0, 200);
  }
  if (rate === null && contract) rate = parseRate(contract);
  const name = listValue(el.NAME);
  const activeRaw = String(el.ACTIVE ?? "Y").toUpperCase();
  return {
    id: Number(el.ID), iblock_id: iblockId, kind, name, active: activeRaw !== "N",
    contract_type: contract, rate, id_h: null, id_tail: tax ? tax.slice(-4) : null, name_key: brokerNameKey(name),
    props, run_at: runAt, taxDigits: tax,
  };
}

/** crm.contact.list → broker_contacts სტრიქონი (სახელი/ტელეფონი მხოლოდ RPC-ში გამოდის, PII უფლებით). */
export function brokerContactRow(c: Record<string, unknown>, runAt: string) {
  const name = [c.NAME, c.SECOND_NAME, c.LAST_NAME].map((x) => String(x ?? "").trim()).filter(Boolean).join(" ") || null;
  const phones = Array.isArray(c.PHONE) ? (c.PHONE as { VALUE?: string }[]).map((p) => String(p?.VALUE ?? "").trim()).filter(Boolean) : [];
  return {
    id: Number(c.ID),
    created_at: iso(c.DATE_CREATE),
    source_id: String(c.SOURCE_ID ?? "").trim() || null,
    source_desc: String(c.SOURCE_DESCRIPTION ?? "").trim().slice(0, 300) || null,
    name,
    phone: phones[0] ?? null,
    company_el: posInt(c[BROKER_FIELDS.contactCompany]),
    broker_el: posInt(c[BROKER_FIELDS.contactBroker]),
    run_at: runAt,
  };
}

export const BROKER_CONTACT_SELECT = [
  "ID", "NAME", "SECOND_NAME", "LAST_NAME", "DATE_CREATE", "SOURCE_ID", "SOURCE_DESCRIPTION", "PHONE",
  BROKER_FIELDS.contactCompany, BROKER_FIELDS.contactBroker,
];

const posInt = (v: unknown): number | null => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const iso = (v: unknown): string | null => {
  if (!v) return null;
  const t = new Date(String(v));
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
};

export const BROKER_DEAL_SELECT = [
  "ID", "CATEGORY_ID", "STAGE_ID", "DATE_CREATE", "OPPORTUNITY", "CURRENCY_ID", "ASSIGNED_BY_ID", "CONTACT_ID", "SOURCE_ID",
  BROKER_FIELDS.dealCompany, BROKER_FIELDS.dealBroker, BROKER_FIELDS.dealBrokerText, BROKER_FIELDS.dealPct,
];

/** crm.deal.list → broker_deals. % ველიდან: "4,5" / "4.5%" → 0.045. */
export function brokerDealRow(d: Record<string, unknown>, runAt: string) {
  const amount = Number(String(d.OPPORTUNITY ?? "").replace(",", "."));
  return {
    id: Number(d.ID),
    category_id: d.CATEGORY_ID == null || d.CATEGORY_ID === "" ? null : Number(d.CATEGORY_ID),
    stage_id: String(d.STAGE_ID ?? "") || null,
    created_at: iso(d.DATE_CREATE),
    amount: Number.isFinite(amount) && amount > 0 ? amount : null,
    currency: String(d.CURRENCY_ID ?? "") || null,
    assigned: posInt(d.ASSIGNED_BY_ID),
    contact_id: posInt(d.CONTACT_ID),
    source_id: String(d.SOURCE_ID ?? "").trim() || null,
    company_el: posInt(d[BROKER_FIELDS.dealCompany]),
    broker_el: posInt(d[BROKER_FIELDS.dealBroker]),
    broker_text: String(d[BROKER_FIELDS.dealBrokerText] ?? "").trim().slice(0, 200) || null,
    pct: parseRate(d[BROKER_FIELDS.dealPct], true),
    run_at: runAt,
  };
}

export const BROKER_HISTORY_SELECT = ["ID", "CONTACT_ID", "DATE_CREATE", "CATEGORY_ID", "SOURCE_ID", BROKER_FIELDS.dealCompany, BROKER_FIELDS.dealBroker];

/** კონტაქტის ნებისმიერი დილი → broker_contact_deals. */
export function brokerHistoryRow(d: Record<string, unknown>, runAt: string) {
  const src = String(d.SOURCE_ID ?? "").trim() || null;
  return {
    id: Number(d.ID),
    contact_id: posInt(d.CONTACT_ID),
    created_at: iso(d.DATE_CREATE),
    category_id: d.CATEGORY_ID == null || d.CATEGORY_ID === "" ? null : Number(d.CATEGORY_ID),
    source_id: src,
    brokered: !!(posInt(d[BROKER_FIELDS.dealCompany]) || posInt(d[BROKER_FIELDS.dealBroker]) || (src && (BROKER_SOURCE_IDS as readonly string[]).includes(src))),
    run_at: runAt,
  };
}
