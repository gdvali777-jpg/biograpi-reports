import { weekOf } from "./overviewWeekly";

/** ნაგულისხმევი თვე ფიქსირებულია — დეკემბერი 2026, მიმდინარე კალენდარზე არ გადადის. */
export const DEFAULT_MARKETING_MONTH = "2026-12";

const MONTHS = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];

export type DayRange = { from: string; to: string };

export type WeekSpan = { monday: string; sunday: string; label: string };

export function monthBounds(month: string): DayRange {
  const [year, mon] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const mm = String(mon).padStart(2, "0");
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function shortDay(day: string): string {
  return `${day.slice(8, 10)}.${day.slice(5, 7)}`;
}

export function monthLabel(month: string): string {
  const [year, mon] = month.split("-");
  return `${MONTHS[Number(mon) - 1] ?? mon} ${year}`;
}

/** ორშაბათი–კვირა კვირები, რომლებიც თვეს კვეთს. */
export function weeksOverlappingMonth(month: string): WeekSpan[] {
  const { from, to } = monthBounds(month);
  const spans: WeekSpan[] = [];
  let monday = weekOf(from);
  while (monday <= to) {
    const sunday = addDays(monday, 6);
    spans.push({ monday, sunday, label: `${shortDay(monday)}–${shortDay(sunday)}` });
    monday = addDays(monday, 7);
  }
  return spans;
}

/** დეკემბერი 2026 იხსნება 7–13 დეკემბრის კვირაზე; სხვა თვე — ბოლო კვირა. */
export function defaultWeekMonday(month: string): string {
  const weeks = weeksOverlappingMonth(month);
  if (!weeks.length) return `${month}-01`;
  const anchor = month === DEFAULT_MARKETING_MONTH ? "2026-12-13" : weeks[weeks.length - 1].sunday;
  return weeks.find((week) => week.monday <= anchor && anchor <= week.sunday)?.monday ?? weeks[0].monday;
}

export function weekRange(monday: string): DayRange {
  return { from: monday, to: addDays(monday, 6) };
}

export function previousRange(grain: "month" | "week", month: string, monday: string): DayRange {
  if (grain === "week") {
    const prev = addDays(monday, -7);
    return weekRange(prev);
  }
  return monthBounds(shiftMonth(month, -1));
}
