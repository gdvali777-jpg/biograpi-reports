import { localDay } from "./format";

/**
 * Bitrix გაყიდვების მილსადენი.
 * `marketing_deal_attribution` ლიდს ითვლის `where d.category_id = 0`-ით.
 * NULL აქ არ ითვლება: SQL-ში `= 0` NULL-ზე ჭეშმარიტი არ არის.
 */
export const SALES_PIPELINE_CATEGORY = 0;

export function isSalesPipelineDeal(deal: { category_id?: number | null }): boolean {
  return deal.category_id === SALES_PIPELINE_CATEGORY;
}

type CreatedDeal = { category_id?: number | null; createdMs: number; grp: string };

/**
 * ახალი გარიგებები, მიმოხილვის ლიდები, ფანელი, კვირის სვეტის შექმნილი რიგი,
 * გარიგებების ცხრილის „ახალი გარიგებები“ და ტაიმინგი.
 * გაუქმება, ბინის ცვლილება და ხელშეკრულება ამ ფუნქციას არ იყენებს.
 */
export function createdSalesDeals<T extends CreatedDeal>(
  deals: readonly T[],
  from: string,
  to: string,
  grp: string,
): T[] {
  return deals.filter((deal) => {
    if (!isSalesPipelineDeal(deal)) return false;
    const day = localDay(deal.createdMs);
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (grp && deal.grp !== grp) return false;
    return true;
  });
}
