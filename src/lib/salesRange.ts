import { tbilisiDay } from "./domain";
import { monthDayRange, monthKeyOf } from "./monthPicker";

/** სერვერზე გადასაცემი ფანჯარა. from/to არის თბილისის დროის ჩათვლითი საზღვრები, ან null = მთელი პერიოდი. */
export type SalesQuery = {
  from: string | null;
  to: string | null;
  includeActiveBooked: boolean;
};

export const ALL_TIME_SALES_QUERY: SalesQuery = {
  from: null,
  to: null,
  includeActiveBooked: false,
};

const TBILISI_OFFSET = "+04:00";

/** კალენდარული თვე თბილისში: [YYYY-MM-01, YYYY-MM-ბოლო]. */
export function tbilisiMonthDays(now: number | Date = Date.now()): [string, string] {
  const today = tbilisiDay(now instanceof Date ? now : new Date(now));
  const [year, month] = today.split("-");
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return [`${year}-${month}-01`, `${year}-${month}-${String(last).padStart(2, "0")}`];
}

/** დღეები (YYYY-MM-DD) → timestamptz. ცარიელი დღე ნიშნავს ღია საზღვარს. */
export function salesQueryFromDays(fromDay: string, toDay: string, includeActiveBooked = true): SalesQuery {
  return {
    from: fromDay ? `${fromDay}T00:00:00${TBILISI_OFFSET}` : null,
    to: toDay ? `${toDay}T23:59:59.999${TBILISI_OFFSET}` : null,
    includeActiveBooked,
  };
}

/** ნაგულისხმევი ჩატვირთვა: მიმდინარე კალენდარული თვე + ღია ჯავშნები. */
export function defaultSalesQuery(now: number | Date = Date.now()): SalesQuery {
  const [fromDay, toDay] = tbilisiMonthDays(now);
  return salesQueryFromDays(fromDay, toDay, true);
}

export function salesQueryIsBounded(query: SalesQuery): boolean {
  return query.from != null || query.to != null;
}

/** გაყიდვების პერიოდის სელექტი. „month“ მთელი კალენდარული თვეა, არა თვე-დღემდე. */
export function salesPeriodRange(period: string, now: number | Date = Date.now()): [string, string] {
  if (monthKeyOf(period) === period) return monthDayRange(period);
  const today = tbilisiDay(now instanceof Date ? now : new Date(now));
  const d = new Date(`${today}T00:00:00Z`);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  switch (period) {
    case "month": return tbilisiMonthDays(now);
    case "prev": {
      const a = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
      const b = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0));
      return [iso(a), iso(b)];
    }
    case "30": return [iso(new Date(d.getTime() - 29 * 864e5)), today];
    case "90": return [iso(new Date(d.getTime() - 89 * 864e5)), today];
    case "year": return [`${today.slice(0, 4)}-01-01`, today];
    default: return ["", ""];
  }
}
