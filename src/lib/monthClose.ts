import { isCancelDeal, isSaleDeal } from "./domain";
import type { EnrichedDeal } from "./metrics";

/** თვის დახურვა: მომდევნო თვის 7 რიცხვი, 23:59:59 თბილისის დროით (17.12.2026). */
export const CLOSE_DAY = 7;

/** "YYYY-MM-DD" ხელშეკრულების თარიღი → ამ თვის დახურვის მომენტი (ms). */
export function monthCloseCutoff(contractDay: string): number {
  const y = Number(contractDay.slice(0, 4)), m = Number(contractDay.slice(5, 7)); // 1..12
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return Date.parse(`${ny}-${String(nm).padStart(2, "0")}-${String(CLOSE_DAY).padStart(2, "0")}T23:59:59.999+04:00`);
}

type SaleCandidate = Pick<EnrichedDeal, "contract_date" | "stage_id" | "stageName" | "grp" | "category_id" | "deal_type" | "changed_deal_id" | "change_type" | "stageAt">;

/** გაყიდვაა თუ არა თვის დახურვის მდგომარეობით.
 *  ხელშეკრულების თარიღის თვე M: ითვლება, თუ M+1-ის 7 რიცხვის ბოლოსთვის გაყიდვის ეტაპზე იყო.
 *  მიმდინარე (ჯერ დაუხურავ) თვეში — ამჟამინდელი ეტაპით.
 *  გაუქმება გაყიდვას არ აკლებს (GD 17.12.2026): გაუქმებული ხელშეკრულება თავის თვეში გაყიდვად რჩება,
 *  გაუქმება კი გაუქმების თარიღის თვეში ჩანს. */
export function isSaleAtClose(d: SaleCandidate, nowMs = Date.now()): boolean {
  if (!d.contract_date) return false;
  if (isCancelDeal(d)) return true;
  const cutoff = monthCloseCutoff(d.contract_date);
  if (!Number.isFinite(cutoff) || cutoff >= nowMs) return isSaleDeal(d);
  const seg = d.stageAt(cutoff);
  // ისტორია არ გვაქვს (ძველი გარიგება) — ამჟამინდელი ეტაპით
  if (!seg) return isSaleDeal(d);
  const atClose = { deal_type: d.deal_type, category_id: d.category_id, changed_deal_id: d.changed_deal_id, change_type: d.change_type, stage_id: seg.stage_id, stageName: seg.stage, grp: seg.grp };
  return isSaleDeal(atClose) || isCancelDeal(atClose);
}

/** შერჩეული პერიოდის ბოლო თვე ჯერ დახურული არ არის? (ჩვენებისთვის) */
export function openCloseDate(toDay: string, nowMs = Date.now()): string | null {
  if (!toDay) return null;
  const cutoff = monthCloseCutoff(toDay);
  if (cutoff < nowMs) return null;
  return new Date(cutoff + 4 * 3600e3).toISOString().slice(0, 10);
}
