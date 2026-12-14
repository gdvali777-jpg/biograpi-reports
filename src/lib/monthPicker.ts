/**
 * თვის ამრჩევის საზღვრები.
 *
 * `EARLIEST_DATA_MONTH` არის იატაკი, როცა ჩატვირთული მონაცემი თვეების სიას არ იძლევა.
 * იგივე თვეა სინქის ნაგულისხმევი `since` (`2026-01-01`), დიჯიტალ KPI-ის `p_from` და დემო გარიგებების დასაწყისი.
 * გაყიდვები უპირატესობას `settings.sync.since`-ს ანიჭებს, დიჯიტალი — ჩატვირთული KPI-ის პირველ თვეს.
 * მომავალი თვე სიაში არ შედის.
 */
export const EARLIEST_DATA_MONTH = "2026-01";

export const MONTHS_KA = [
  "იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი",
  "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი",
] as const;

const TBILISI_OFFSET_MS = 4 * 3600_000;
const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

export type MonthChoice = { value: string; label: string; current: boolean };
export type MonthGroup = { year: string; months: MonthChoice[] };

/** თბილისის კალენდარული დღე (UTC+4, ზაფხულის დროის გარეშე). */
export function tbilisiDayKey(now = new Date()): string {
  return new Date(now.getTime() + TBILISI_OFFSET_MS).toISOString().slice(0, 10);
}

export function currentMonthKey(now = new Date()): string {
  return tbilisiDayKey(now).slice(0, 7);
}

/** `YYYY-MM` ან `YYYY-MM-DD` → `YYYY-MM`. არასწორი მნიშვნელობა — null. */
export function monthKeyOf(value: string): string | null {
  const key = value.slice(0, 7);
  return MONTH_KEY.test(key) ? key : null;
}

export function georgianMonthLabel(value: string): string {
  const key = monthKeyOf(value);
  if (!key) return value;
  const [year, mon] = key.split("-");
  return `${MONTHS_KA[Number(mon) - 1]} ${year}`;
}

/** კალენდარული თვე ჩათვლით: [YYYY-MM-01, YYYY-MM-ბოლო]. */
export function monthDayRange(month: string): [string, string] {
  const key = monthKeyOf(month);
  if (!key) return ["", ""];
  const [year, mon] = key.split("-").map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const mm = String(mon).padStart(2, "0");
  return [`${year}-${mm}-01`, `${year}-${mm}-${String(last).padStart(2, "0")}`];
}

export function shiftMonthKey(month: string, delta: number): string {
  const key = monthKeyOf(month) ?? month.slice(0, 7);
  const [year, mon] = key.split("-").map(Number);
  const next = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** `earliest`-იდან მიმდინარე თვის ჩათვლით, ზრდადობით. მომავალი თვე არ არის. */
export function listMonthKeys(now = new Date(), earliest = EARLIEST_DATA_MONTH): string[] {
  const current = currentMonthKey(now);
  let start = monthKeyOf(earliest) ?? EARLIEST_DATA_MONTH;
  if (start > current) start = current;
  const out: string[] = [];
  for (let cursor = start; cursor <= current && out.length < 480; cursor = shiftMonthKey(cursor, 1)) out.push(cursor);
  return out;
}

/**
 * წლების ჯგუფები კლებადობით (2026, 2025, …), თვეები წელიწადში კლებადობით.
 * `present` თუ არის, იატაკი პირველი ჩატვირთული თვეა და შუალედი მიმდინარემდე ივსება.
 * `present`-ის მომავალი თვე იგდეს.
 */
export function buildMonthGroups(now = new Date(), options?: {
  earliest?: string;
  present?: readonly string[];
  label?: (value: string) => string;
  valueFor?: (monthKey: string) => string;
  include?: readonly string[];
}): MonthGroup[] {
  const current = currentMonthKey(now);
  const presentKeys = (options?.present ?? [])
    .map((value) => monthKeyOf(value))
    .filter((key): key is string => !!key && key <= current);
  const includeKeys = (options?.include ?? [])
    .map((value) => monthKeyOf(value))
    .filter((key): key is string => !!key && key <= current);
  const fallback = monthKeyOf(options?.earliest ?? "") ?? EARLIEST_DATA_MONTH;
  const spanStart = presentKeys.length
    ? presentKeys.reduce((min, key) => (key < min ? key : min))
    : fallback;
  const keys = new Set(listMonthKeys(now, spanStart));
  for (const key of includeKeys) keys.add(key);
  const valueFor = options?.valueFor ?? ((key: string) => key);
  const labelOf = options?.label ?? ((value: string) => georgianMonthLabel(value));
  const choices = [...keys].sort().map((key) => {
    const value = valueFor(key);
    return { key, value, label: labelOf(value), current: key === current, year: key.slice(0, 4) };
  });
  const years = [...new Set(choices.map((choice) => choice.year))].sort((a, b) => b.localeCompare(a));
  return years.map((year) => ({
    year,
    months: choices
      .filter((choice) => choice.year === year)
      .sort((a, b) => b.key.localeCompare(a.key))
      .map(({ value, label, current: isCurrent }) => ({ value, label, current: isCurrent })),
  }));
}
