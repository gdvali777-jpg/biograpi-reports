import {
  EARLIEST_DATA_MONTH,
  buildMonthGroups,
  georgianMonthLabel,
  listMonthKeys,
  monthDayRange,
  shiftMonthKey,
  tbilisiDayKey,
  type MonthGroup,
} from "./monthPicker";
import { weekOf } from "./overviewWeekly";

/** თბილისის კალენდარული დღე (UTC+4, ზაფხულის დროის გარეშე). */
export function tbilisiToday(now = new Date()): string {
  return tbilisiDayKey(now);
}

export function currentMarketingMonth(now = new Date()): string {
  return tbilisiToday(now).slice(0, 7);
}

/** მიმდინარე თვე ჯერ არ დასრულებულა — წინა სრულ თვესთან დელტა არ ჩანს. */
export function isPartialMonth(month: string, now = new Date()): boolean {
  const today = tbilisiToday(now);
  if (today.slice(0, 7) !== month) return false;
  return today < monthBounds(month).to;
}

export type DayRange = { from: string; to: string };

export type WeekSpan = { monday: string; sunday: string; label: string };

export function monthBounds(month: string): DayRange {
  const [from, to] = monthDayRange(month);
  return { from, to };
}

export function shiftMonth(month: string, delta: number): string {
  return shiftMonthKey(month, delta);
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
  return georgianMonthLabel(month);
}

export const OPEN_COHORT_NOTE = "ახალი კოჰორტა ჯერ არ დახურულა";

function monthOptionLabel(value: string, current: string): string {
  const text = monthLabel(value);
  return value.slice(0, 7) === current ? `${text} — ${OPEN_COHORT_NOTE}` : text;
}

/** პირველი მონაცემის თვიდან დღევანდლის ჩათვლით. მომავალი თვე სიაში არ არის. */
export function marketingMonthOptions(now = new Date()): { value: string; label: string; open: boolean }[] {
  const current = currentMarketingMonth(now);
  return listMonthKeys(now, EARLIEST_DATA_MONTH).map((value) => {
    const open = value === current;
    return { value, open, label: monthOptionLabel(value, current) };
  });
}

/** წლების ჯგუფები კლებადობით — ამრჩევის საერთო კომპონენტისთვის. */
export function marketingMonthGroups(now = new Date()): MonthGroup[] {
  const current = currentMarketingMonth(now);
  return buildMonthGroups(now, {
    earliest: EARLIEST_DATA_MONTH,
    label: (value) => monthOptionLabel(value, current),
  });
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

/** მიმდინარე თვეში — კვირა, რომელშიც თბილისის დღევანდელი დღეა. სხვა თვე — ბოლო კვირა. */
export function defaultWeekMonday(month: string, now = new Date()): string {
  const weeks = weeksOverlappingMonth(month);
  if (!weeks.length) return `${month}-01`;
  const today = tbilisiToday(now);
  const anchor = today.slice(0, 7) === month ? today : weeks[weeks.length - 1].sunday;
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
