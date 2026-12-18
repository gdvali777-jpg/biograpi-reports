import { isCancelDeal, isSaleDeal, type DealTypeInput } from "./domain";

/** თვის დახურვა: მომდევნო თვის 7 რიცხვი, 23:59:59 თბილისის დროით (17.12.2026). */
export const CLOSE_DAY = 7;

/** "YYYY-MM-DD" ხელშეკრულების თარიღი → ამ თვის დახურვის მომენტი (ms). */
export function monthCloseCutoff(contractDay: string): number {
  const y = Number(contractDay.slice(0, 4)), m = Number(contractDay.slice(5, 7)); // 1..12
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return Date.parse(`${ny}-${String(nm).padStart(2, "0")}-${String(CLOSE_DAY).padStart(2, "0")}T23:59:59.999+04:00`);
}

/** ხელშეკრულების თარიღით გაყიდვა — ერთი წესი მთელ პორტალში (GD 18.12.2026):
 *  ხელშეკრულების თარიღი შევსებულია და გარიგება 4 გაყიდვის ეტაპიდან ერთ-ერთზეა,
 *  ან შემდეგ გაუქმდა (გაუქმება გაყიდვას არ აკლებს; გაუქმება გაუქმების თარიღის თვეში ჩანს).
 *  ბინის ცვლილება არ ითვლება — ახალი გარიგებაა გაყიდვა. თვე 7 რიცხვში იხურება (მხოლოდ წარწერა). */
export function isContractSale(d: DealTypeInput & { contract_date?: string | null }): boolean {
  if (!d.contract_date) return false;
  return isSaleDeal(d) || isCancelDeal(d);
}

/** შერჩეული პერიოდის ბოლო თვე ჯერ დახურული არ არის? (ჩვენებისთვის) */
export function openCloseDate(toDay: string, nowMs = Date.now()): string | null {
  if (!toDay) return null;
  const cutoff = monthCloseCutoff(toDay);
  if (cutoff < nowMs) return null;
  return new Date(cutoff + 4 * 3600e3).toISOString().slice(0, 10);
}
