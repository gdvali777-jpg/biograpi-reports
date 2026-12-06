// სამუშაო დროის გამოთვლა: მხოლოდ სამუშაო დღეები და საათები
// (ნაგულისხმევად ორშ–პარ 10:00–18:00, თბილისის დრო UTC+4), დასვენების დღეების გამოკლებით.

export type WorkSchedule = {
  days: number[];        // 1 = ორშაბათი … 7 = კვირა
  start: string;         // "10:00"
  end: string;           // "18:00"
  tz_offset_min: number; // 240 = UTC+4
};

export const DEFAULT_SCHEDULE: WorkSchedule = { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 };

const DAY_MS = 86_400_000;
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

export type Calendar = {
  startMin: number;
  endMin: number;
  dayMinutes: number;
  days: Set<number>;
  offsetMs: number;
  holidays: Set<string>; // "YYYY-MM-DD"
};

export function makeCalendar(s: WorkSchedule = DEFAULT_SCHEDULE, holidays: string[] = []): Calendar {
  const startMin = toMin(s.start), endMin = toMin(s.end);
  return {
    startMin, endMin, dayMinutes: Math.max(0, endMin - startMin),
    days: new Set(s.days), offsetMs: (s.tz_offset_min ?? 240) * 60_000, holidays: new Set(holidays),
  };
}

/** სამუშაო წუთები ორ მომენტს შორის (ms, UTC). */
export function workMinutes(fromMs: number, toMs: number, cal: Calendar): number {
  if (!(toMs > fromMs) || cal.dayMinutes === 0) return 0;
  // ლოკალურ „ფსევდო-UTC“ დროზე გადაყვანა
  const a = fromMs + cal.offsetMs, b = toMs + cal.offsetMs;
  let day = Math.floor(a / DAY_MS) * DAY_MS;
  const lastDay = Math.floor(b / DAY_MS) * DAY_MS;
  let total = 0;
  // სრული კვირების სწრაფი გამოტოვება გრძელი პერიოდებისთვის
  for (; day <= lastDay; day += DAY_MS) {
    const d = new Date(day);
    const dow = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    if (!cal.days.has(dow)) continue;
    if (cal.holidays.size && cal.holidays.has(d.toISOString().slice(0, 10))) continue;
    const ws = day + cal.startMin * 60_000, we = day + cal.endMin * 60_000;
    const s = Math.max(ws, a), e = Math.min(we, b);
    if (e > s) total += (e - s) / 60_000;
  }
  return total;
}

/** „3 დღე 4 სთ 20 წთ“ — 1 სამუშაო დღე = განრიგის საათები (8 სთ). */
export function fmtWork(min: number | null | undefined, cal: Calendar, short = false): string {
  if (min === null || min === undefined || !Number.isFinite(min)) return "—";
  const m = Math.round(min);
  if (m <= 0) return short ? "0 სთ" : "0 წთ";
  const dm = cal.dayMinutes || 480;
  const days = Math.floor(m / dm);
  const hours = Math.floor((m % dm) / 60);
  const mins = m % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days} დღე`);
  if (hours) parts.push(`${hours} სთ`);
  if (!short && mins && days < 5) parts.push(`${mins} წთ`);
  if (!parts.length) parts.push(`${mins} წთ`);
  return parts.slice(0, short ? 2 : 3).join(" ");
}

export const toWorkDays = (min: number | null | undefined, cal: Calendar) =>
  min === null || min === undefined ? null : min / (cal.dayMinutes || 480);
