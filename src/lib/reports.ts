import { excelPrice, isCancelDeal, isChangeDeal, isSaleDeal, type DealTypeInput } from "./domain";
import { fmtDay } from "./format";

export type ReportDeal = DealTypeInput & {
  id: number;
  project: string;
  stageName: string;
  contract_date: string | null;
  contract_cancel_date: string | null;
  change_date?: string | null;
  price?: number | null;
  sq_m?: number | null;
  total_price?: number | null;
  amount?: number | null;
  area?: number | null;
  apt?: { total: number | null; area: number | null };
};

export type MonthStat = {
  month: string;
  salesCount: number;
  cancelCount: number;
  cancelValue: number;
  cancelSqm: number;
  /** გაუქმება / იმ თვის გაყიდვები. გაყიდვა 0-ია → null (პროცენტს არ ვიგონებთ). */
  rate: number | null;
};

export type ProjectStat = { project: string; count: number; value: number; sqm: number };

export function inDayRange(day: string | null | undefined, from = "", to = ""): boolean {
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function dealValue(deal: ReportDeal): number {
  return excelPrice(deal) ?? 0;
}

/** ბინის ცვლილების თარიღი = გადაცვლის თარიღი, სანაცვლოდ ხელშეკრულების თარიღი. */
export function changeDay(deal: ReportDeal): string | null {
  return deal.change_date || deal.contract_date;
}

export function dealArea(deal: ReportDeal): number {
  const value = deal.apt?.area ?? deal.sq_m ?? deal.area ?? 0;
  return Number.isFinite(value) ? value : 0;
}

const MONTHS = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];

export function monthLabel(ym: string): string {
  const [year, month] = ym.split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${name} ${year}` : ym;
}

function monthOf(day: string | null | undefined): string | null {
  if (!day || day.length < 7) return null;
  return day.slice(0, 7);
}

/**
 * თვის ჭრილში გაუქმება გაყიდვასთან შედარებით.
 * გაყიდვაში არ შედის გაუქმება და ბინის ცვლილება — სვოპი ჯამს არ აორმაგებს.
 */
export function monthlyCancellationStats(deals: ReportDeal[], from = "", to = ""): MonthStat[] {
  const sales = deals.filter((deal) => isSaleDeal(deal) && inDayRange(deal.contract_date, from, to));
  const cancels = deals.filter((deal) => isCancelDeal(deal) && inDayRange(deal.contract_cancel_date, from, to));
  const months = new Set<string>();
  for (const deal of sales) {
    const month = monthOf(deal.contract_date);
    if (month) months.add(month);
  }
  for (const deal of cancels) {
    const month = monthOf(deal.contract_cancel_date);
    if (month) months.add(month);
  }
  return [...months].sort().map((month) => {
    const monthSales = sales.filter((deal) => monthOf(deal.contract_date) === month);
    const monthCancels = cancels.filter((deal) => monthOf(deal.contract_cancel_date) === month);
    const salesCount = monthSales.length;
    return {
      month,
      salesCount,
      cancelCount: monthCancels.length,
      cancelValue: round2(monthCancels.reduce((sum, deal) => sum + dealValue(deal), 0)),
      cancelSqm: round2(monthCancels.reduce((sum, deal) => sum + dealArea(deal), 0)),
      rate: salesCount ? monthCancels.length / salesCount : null,
    };
  });
}

export function projectStats(deals: ReportDeal[]): ProjectStat[] {
  const grouped = new Map<string, ProjectStat>();
  for (const deal of deals) {
    const current = grouped.get(deal.project) ?? { project: deal.project, count: 0, value: 0, sqm: 0 };
    current.count += 1;
    current.value += dealValue(deal);
    current.sqm += dealArea(deal);
    grouped.set(deal.project, current);
  }
  return [...grouped.values()]
    .map((row) => ({ ...row, value: round2(row.value), sqm: round2(row.sqm) }))
    .sort((a, b) => b.count - a.count || b.value - a.value || a.project.localeCompare(b.project, "ka"));
}

export function changeDeals(deals: ReportDeal[], from = "", to = ""): ReportDeal[] {
  return deals.filter((deal) => isChangeDeal(deal) && inDayRange(changeDay(deal), from, to));
}

export function saleDeals(deals: ReportDeal[], from = "", to = ""): ReportDeal[] {
  return deals.filter((deal) => isSaleDeal(deal) && inDayRange(deal.contract_date, from, to));
}

export function cancelDeals(deals: ReportDeal[], from = "", to = ""): ReportDeal[] {
  return deals.filter((deal) => isCancelDeal(deal) && inDayRange(deal.contract_cancel_date, from, to));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export type SalesReportLine = {
  id: number;
  project: string;
  stageName: string;
  responsible: string;
  contract_date?: string | null;
  floor?: string | null;
  apartment?: string | null;
  apartment_no?: string | null;
  source: string;
  channelLabel: string;
};

/** `#/sales/report` ცხრილი, CSV და Excel ერთსა და იმავე ფურცელს იყენებს. არხის სვეტი `channelLabel`-ია. */
export function salesReportSheet<T extends SalesReportLine>(
  deals: readonly T[],
  clientName: (deal: T) => string,
  personalId: (deal: T) => string,
  valueOf: (deal: T) => number,
): (string | number | null)[][] {
  const total = deals.reduce((sum, deal) => sum + valueOf(deal), 0);
  return [
    ["#", "პროექტი", "გარიგების/ხელშეკრულების ნომერი", "ეტაპი", "სახელი და გვარი/კომპანიის დასახელება", "პასუხისმგებელი", "პირადი ნომერი/საიდენტიფიკაციო", "ბინის ღირებულება", "ხელშეკრულების გაფორმების თარიღი", "სართული", "ბინის №", "არხი", "რა არხით გაიგო ინფორმაცია"],
    ...deals.map((deal, index) => [
      index + 1,
      deal.project,
      deal.id,
      deal.stageName,
      clientName(deal),
      deal.responsible,
      personalId(deal),
      valueOf(deal),
      deal.contract_date ? fmtDay(deal.contract_date) : "",
      deal.floor ?? "",
      deal.apartment || deal.apartment_no || "",
      deal.source,
      deal.channelLabel,
    ]),
    ["ჯამი", "", "", "", "", "", "", Math.round(total * 100) / 100, "", "", "", "", ""],
  ];
}
