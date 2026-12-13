import { localDay } from "./format";

/** ერთი კვირის სვეტის სიგანე, რომ ორი რიცხვი ერთმანეთს არ შეეჯახოს. */
export const WEEKLY_COLUMN_PX = 88;
/** Y ღერძის ადგილი, რომ პირველი კვირის ლეიბლი არ მოიჭრას. */
const WEEKLY_AXIS_PX = 36;

export type WeeklyPoint = {
  /** კვირის ორშაბათი, YYYY-MM-DD. */
  week: string;
  /** `DD.MM` — წლის გარეშე. */
  label: string;
  created: number;
  sold: number;
};

type CreatedDeal = { createdMs: number };
type SoldDeal = { contract_date?: string | null };

/**
 * `day` არის უკვე კალენდარული დღე `YYYY-MM-DD`.
 * აბრუნებს იმ ორშაბათი–კვირა კვირის ორშაბათს (UTC თარიღით).
 */
export function weekOf(day: string): string {
  const t = new Date(`${day}T00:00:00Z`);
  return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
}

/** ზოლის ზედა რიცხვი. 0 არ იწერება, რომ ცარიელი სვეტი სუფთა დარჩეს. */
export function weeklyCountLabel(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n !== 0 ? String(n) : "";
}

/** დადებით მნიშვნელობას მინიმუმ 3px სიმაღლე აქვს. 0, უარყოფითი და ცარიელი სვეტი არ იხატება. */
export function weeklyMinPointSize(value: number | null | undefined): number {
  return Number(value) > 0 ? 3 : 0;
}

/** შიდა სიგანე. ბარათზე ვერ ეტევა → ჰორიზონტალური სქროლი, გვერდი არ იწელება. */
export function weeklyChartMinWidth(weekCount: number): number {
  if (weekCount <= 0) return 0;
  return weekCount * WEEKLY_COLUMN_PX + WEEKLY_AXIS_PX;
}

/**
 * ახალი გარიგებები — შექმნის თბილისის დღით.
 * გაყიდვები — ხელშეკრულების თარიღით.
 * კვირები ქრონოლოგიურად, ლეიბლი `DD.MM`.
 */
export function buildWeeklySeries(deals: readonly CreatedDeal[], sales: readonly SoldDeal[]): WeeklyPoint[] {
  const buckets = new Map<string, { week: string; created: number; sold: number }>();
  const at = (week: string) => {
    let row = buckets.get(week);
    if (!row) {
      row = { week, created: 0, sold: 0 };
      buckets.set(week, row);
    }
    return row;
  };
  for (const deal of deals) at(weekOf(localDay(deal.createdMs))).created += 1;
  for (const deal of sales) {
    if (!deal.contract_date) continue;
    at(weekOf(deal.contract_date)).sold += 1;
  }
  return [...buckets.values()]
    .sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : 0))
    .map((row) => ({ ...row, label: row.week.slice(5).split("-").reverse().join(".") }));
}
