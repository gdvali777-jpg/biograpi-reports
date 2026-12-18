// Bitrix24 list 19 "ჩარიცხვები" → public.bx_payments row. Pure: used by bitrix-sync and by vitest.
// Only the fields the finance report needs. Personal number (PROPERTY_214) and date of birth (PROPERTY_213)
// are never read into the row.
import { parseBitrixNumber } from "./domain.ts";

export const PAYMENTS_IBLOCK = { IBLOCK_TYPE_ID: "lists", IBLOCK_ID: 19 } as const;
/** GD 18.12.2026: the report covers 2026 only. */
export const PAYMENTS_YEAR = 2026;
/** Full re-read at most once per this many hours (the list is ~14k rows a year). */
export const PAYMENTS_EVERY_HOURS = 20;

export const PAYMENT_PROPS = {
  dealLink: "PROPERTY_140",
  date: "PROPERTY_133",
  refund: "PROPERTY_514",
  outflow: "PROPERTY_135",
  amountUsd: "PROPERTY_143",
  purpose: "PROPERTY_137",
  opType: "PROPERTY_139",
  dealId: "PROPERTY_141",
  amountGel: "PROPERTY_161",
  surname: "PROPERTY_212",
  name: "PROPERTY_215",
  bankPaymentId: "PROPERTY_313",
  project: "PROPERTY_459",
  bankType: "PROPERTY_460",
  entrySource: "PROPERTY_540",
} as const;

/** Bitrix list filter for one calendar year (portal date format dd/mm/yyyy). */
export function paymentsYearFilter(year: number): Record<string, string> {
  return { ">=PROPERTY_133": `01/01/${year}`, "<=PROPERTY_133": `31/12/${year}` };
}

/** List property values come as { valueId: value } (or an array / plain value). First non-empty value. */
export function listValue(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const values = Array.isArray(raw) ? raw : typeof raw === "object" ? Object.values(raw as Record<string, unknown>) : [raw];
  for (const v of values) {
    const s = v === null || v === undefined ? "" : String(v).trim();
    if (s) return s;
  }
  return null;
}

/** "02/01/2026" or "02.01.2026" → "2026-01-02". */
export function listDate(raw: unknown): string | null {
  const s = listValue(raw);
  if (!s) return null;
  const m = s.match(/^(\d{2})[./](\d{2})[./](\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  const iso = s.match(/^\d{4}-\d{2}-\d{2}/);
  return iso ? iso[0] : null;
}

/** "94670", "D_94670", "94670 " → 94670. */
export function listDealId(raw: unknown): number | null {
  const s = listValue(raw);
  if (!s) return null;
  const m = s.match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const money = (raw: unknown): number | null => {
  const n = parseBitrixNumber(listValue(raw));
  return n === null ? null : Math.round(n * 100) / 100;
};

/** Enumeration value id → label, from lists.field.get DISPLAY_VALUES_FORM. */
export type EnumLabels = Record<string, Record<string, string>>;

export function paymentRow(el: Record<string, unknown>, enums: EnumLabels, syncedAt: string) {
  const P = PAYMENT_PROPS;
  const label = (code: string) => {
    const v = listValue(el[code]);
    return v === null ? null : (enums[code]?.[v] ?? v);
  };
  const surname = listValue(el[P.surname]);
  const name = listValue(el[P.name]);
  const payer = [surname, name && !(surname ?? "").includes(name) ? name : null].filter(Boolean).join(" ") || null;
  return {
    id: Number(el.ID),
    pay_date: listDate(el[P.date]),
    amount_usd: money(el[P.amountUsd]),
    amount_gel: money(el[P.amountGel]),
    outflow: money(el[P.outflow]),
    purpose: listValue(el[P.purpose]),
    payer,
    deal_id: listDealId(el[P.dealLink]),
    deal_id_alt: listDealId(el[P.dealId]),
    bank_payment_id: listValue(el[P.bankPaymentId]),
    bank_type: listValue(el[P.bankType])?.toUpperCase() ?? null,
    is_refund: /^(yes|კი|y|1)$/i.test(label(P.refund) ?? ""),
    project: listValue(el[P.project])?.toUpperCase() ?? null,
    op_type: listValue(el[P.opType]),
    entry_source: label(P.entrySource),
    synced_at: syncedAt,
  };
}

export type PaymentRow = ReturnType<typeof paymentRow>;

/** True when a full year pass is due. */
export function paymentsDue(lastDoneAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastDoneAt) return true;
  const t = new Date(lastDoneAt).getTime();
  return !Number.isFinite(t) || now - t >= PAYMENTS_EVERY_HOURS * 3600_000;
}
