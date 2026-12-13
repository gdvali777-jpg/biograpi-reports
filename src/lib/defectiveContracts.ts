// დახარვეზებული ხელშეკრულებების მიმდინარე მდგომარეობა.
// ფილტრი მხოლოდ category_id = 0 და stage_id = UC_JZUOYF. პერიოდი არ მოქმედებს.
// დაყოვნება სამუშაო საათია (ორშ–პარ 10:00–18:00, თბილისი) და დასვენების დღეებს აკლებს.

import { normalizeProject } from "./brand";
import { DEFECTIVE_STAGE_ID, excelPrice, parseBitrixDate, tbilisiDay } from "./domain";
import { avg, median } from "./metrics";
import type { Calendar } from "./worktime";
import { workMinutes } from "./worktime";

export const BUSINESS_DAY_MINUTES = 480;
export const AGING_AMBER_MINUTES = 8 * 60;
export const AGING_RED_MINUTES = 24 * 60;

export type AgingTone = "neutral" | "warn" | "bad" | "unknown";

export type DefectiveHistory = {
  id: number;
  deal_id: number;
  stage_id: string;
  category_id?: number | null;
  type_id?: number | null;
  created_time: string;
};

export type DefectiveDeal = {
  id: number;
  category_id?: number | null;
  stage_id: string;
  grp?: string | null;
  type_id?: string | number | null;
  date_create?: string | null;
  project?: string | null;
  project_raw?: string | null;
  assigned_name?: string | null;
  responsible?: string | null;
  source_id?: string | null;
  source_name?: string | null;
  source?: string | null;
  floor?: string | null;
  apartment?: string | null;
  apartment_no?: string | null;
  amount?: number | null;
  price?: number | null;
  total_price?: number | null;
  apt?: { total: number | null } | null;
  currency?: string | null;
  contact_name?: string | null;
  personal_id?: string | null;
  raw?: { MOVED_TIME?: unknown } | null;
  moved_time?: string | null;
};

export type DefectiveFilter = {
  project?: string;
  manager?: string;
  sourceKeys?: string[];
};

export type DefectiveRow = {
  id: number;
  project: string;
  floor: string | null;
  apartment: string | null;
  manager: string;
  sourceKey: string;
  sourceLabel: string;
  usd: number | null;
  currency: string;
  enteredAt: string | null;
  day: string | null;
  businessMinutes: number | null;
  tone: AgingTone;
  clientName: string | null;
  personalId: string | null;
};

export type DefectiveDaily = {
  day: string;
  label: string;
  count: number;
  usd: number;
};

export type DefectiveKpis = {
  count: number;
  usd: number;
  addedToday: number;
  avg: number | null;
  median: number | null;
  max: number | null;
};

type OrderedHistory = DefectiveHistory & { t: number };

/** წყაროს სტაბილური გასაღები. source_id პირველია, სახელი მხოლოდ მაშინ, როცა id არ არის. */
export function sourceKey(deal: { source_id?: string | null; source_name?: string | null; source?: string | null }): string {
  const id = (deal.source_id ?? "").trim();
  if (id) return id;
  const name = (deal.source_name ?? deal.source ?? "").trim();
  return name || "(არ არის მითითებული)";
}

export function sourceLabel(deal: { source_id?: string | null; source_name?: string | null; source?: string | null }): string {
  const name = (deal.source_name ?? deal.source ?? "").trim();
  if (name) return name;
  const id = (deal.source_id ?? "").trim();
  return id || "(არ არის მითითებული)";
}

/** მკაცრი ჭრილი: მხოლოდ გაყიდვების მილსადენის მიმდინარე UC_JZUOYF. grp არასდროს წყვეტს. */
export function isDefectiveContract(deal: { category_id?: number | null; stage_id?: string | null; grp?: string | null }): boolean {
  return deal.category_id === 0 && deal.stage_id === DEFECTIVE_STAGE_ID;
}

function pipelineHistory(history: DefectiveHistory[]): OrderedHistory[] {
  return history
    .filter((row) => (row.category_id ?? 0) === 0)
    .map((row) => ({ ...row, t: Date.parse(row.created_time) }))
    .filter((row) => Number.isFinite(row.t))
    .sort((a, b) => a.t - b.t || a.id - b.id);
}

/**
 * მიმდინარე უწყვეტი ყოფნის დასაწყისი UC_JZUOYF-ში.
 * ბოლო ის სტრიქონი, რომლის წინა სტრიქონი სხვა ეტაპია (ან წინა სტრიქონი არ არის).
 * გასვლა და ხელახალი შესვლა ითვლის მხოლოდ ბოლო შესვლიდან.
 */
export function contiguousDefectiveEntry(history: DefectiveHistory[]): string | null {
  const rows = pipelineHistory(history);
  let entry: string | null = null;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].stage_id !== DEFECTIVE_STAGE_ID) continue;
    const prev = rows[i - 1];
    if (!prev || prev.stage_id !== DEFECTIVE_STAGE_ID) entry = rows[i].created_time;
  }
  return entry;
}

function movedTime(deal: DefectiveDeal): string | null {
  return parseBitrixDate(deal.raw?.MOVED_TIME) ?? parseBitrixDate(deal.moved_time);
}

/** date_create მხოლოდ მაშინ, თუ გარიგება პირდაპირ UC_JZUOYF-ში შეიქმნა (ისტორიის ან გარიგების type_id = 1). */
export function createdDirectlyInDefective(deal: DefectiveDeal, history: DefectiveHistory[]): boolean {
  const rows = history.filter((row) => (row.category_id ?? 0) === 0);
  const creation = rows.find((row) => Number(row.type_id) === 1);
  if (creation) return creation.stage_id === DEFECTIVE_STAGE_ID;
  return Number(deal.type_id) === 1 && deal.stage_id === DEFECTIVE_STAGE_ID;
}

export function resolveEnteredStageAt(deal: DefectiveDeal, history: DefectiveHistory[]): string | null {
  const fromHistory = contiguousDefectiveEntry(history);
  if (fromHistory) return fromHistory;
  const moved = movedTime(deal);
  if (moved) return moved;
  if (createdDirectlyInDefective(deal, history)) {
    const created = deal.date_create ? Date.parse(deal.date_create) : NaN;
    if (Number.isFinite(created)) return deal.date_create ?? null;
  }
  return null;
}

export function agingTone(minutes: number | null | undefined): AgingTone {
  if (minutes == null || !Number.isFinite(minutes)) return "unknown";
  if (minutes < AGING_AMBER_MINUTES) return "neutral";
  if (minutes <= AGING_RED_MINUTES) return "warn";
  return "bad";
}

/** 8 საათზე ნაკლები: „6 სთ 20 წთ“. 8 საათიდან: „2 სამ. დღე 3 სთ“. 1 სამუშაო დღე = 480 წუთი. */
export function fmtBusinessAging(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return "—";
  const m = Math.max(0, Math.round(min));
  if (m < BUSINESS_DAY_MINUTES) {
    const hours = Math.floor(m / 60);
    const mins = m % 60;
    if (hours && mins) return `${hours} სთ ${mins} წთ`;
    if (hours) return `${hours} სთ`;
    return `${mins} წთ`;
  }
  const days = Math.floor(m / BUSINESS_DAY_MINUTES);
  const hours = Math.floor((m % BUSINESS_DAY_MINUTES) / 60);
  if (hours) return `${days} სამ. დღე ${hours} სთ`;
  return `${days} სამ. დღე`;
}

export function fmtEntryShort(iso: string | null | undefined): string {
  if (!iso) return "თარიღი უცნობია";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "თარიღი უცნობია";
  const s = new Date(parsed + 4 * 3600_000).toISOString();
  return `${s.slice(8, 10)}.${s.slice(5, 7)} ${s.slice(11, 16)}`;
}

export function dayLabel(day: string): string {
  return `${day.slice(8, 10)}.${day.slice(5, 7)}`;
}

function matchesFilter(row: Pick<DefectiveRow, "project" | "manager" | "sourceKey">, filters: DefectiveFilter): boolean {
  if (filters.project && row.project !== filters.project) return false;
  if (filters.manager && row.manager !== filters.manager) return false;
  if (filters.sourceKeys && filters.sourceKeys.length > 0 && !filters.sourceKeys.includes(row.sourceKey)) return false;
  return true;
}

export function sortDefectiveRows(rows: DefectiveRow[]): DefectiveRow[] {
  return [...rows].sort((a, b) => {
    const am = a.businessMinutes;
    const bm = b.businessMinutes;
    if (am == null && bm == null) return a.id - b.id;
    if (am == null) return 1;
    if (bm == null) return -1;
    return bm - am || a.id - b.id;
  });
}

export function buildDefectiveContracts(input: {
  deals: DefectiveDeal[];
  history: DefectiveHistory[];
  cal: Calendar;
  now?: number;
  filters?: DefectiveFilter;
  /** მიღებულია და იგნორირდება — სნეპშოტი პერიოდს არ ემორჩილება. */
  period?: { from?: string | null; to?: string | null };
  aliases?: Record<string, string>;
}): DefectiveRow[] {
  void input.period;
  const now = input.now ?? Date.now();
  const filters = input.filters ?? {};
  const byDeal = new Map<number, DefectiveHistory[]>();
  for (const row of input.history) {
    const list = byDeal.get(row.deal_id);
    if (list) list.push(row);
    else byDeal.set(row.deal_id, [row]);
  }
  const rows: DefectiveRow[] = [];
  for (const deal of input.deals) {
    if (!isDefectiveContract(deal)) continue;
    const history = byDeal.get(deal.id) ?? [];
    const enteredAt = resolveEnteredStageAt(deal, history);
    const enteredMs = enteredAt ? Date.parse(enteredAt) : NaN;
    const businessMinutes = Number.isFinite(enteredMs) ? workMinutes(enteredMs, now, input.cal) : null;
    const day = enteredAt ? tbilisiDay(enteredAt) || null : null;
    const project = deal.project || normalizeProject(deal.project_raw, input.aliases);
    const row: DefectiveRow = {
      id: deal.id,
      project,
      floor: deal.floor ?? null,
      apartment: deal.apartment || deal.apartment_no || null,
      manager: deal.responsible || deal.assigned_name || "—",
      sourceKey: sourceKey(deal),
      sourceLabel: sourceLabel(deal),
      usd: excelPrice(deal),
      currency: deal.currency || "USD",
      enteredAt,
      day,
      businessMinutes,
      tone: agingTone(businessMinutes),
      clientName: deal.contact_name ?? null,
      personalId: deal.personal_id ?? null,
    };
    if (!matchesFilter(row, filters)) continue;
    rows.push(row);
  }
  return sortDefectiveRows(rows);
}

export function defectiveDaily(rows: DefectiveRow[]): DefectiveDaily[] {
  const map = new Map<string, DefectiveDaily>();
  for (const row of rows) {
    if (!row.day) continue;
    const current = map.get(row.day) ?? { day: row.day, label: dayLabel(row.day), count: 0, usd: 0 };
    current.count += 1;
    current.usd += row.usd ?? 0;
    map.set(row.day, current);
  }
  return [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function defectiveKpis(rows: DefectiveRow[], now: number = Date.now()): DefectiveKpis {
  const timed = rows.map((row) => row.businessMinutes).filter((value): value is number => value != null && Number.isFinite(value));
  const today = tbilisiDay(now);
  return {
    count: rows.length,
    usd: rows.reduce((sum, row) => sum + (row.usd ?? 0), 0),
    addedToday: rows.filter((row) => row.day && row.day === today).length,
    avg: timed.length ? avg(timed) : null,
    median: timed.length ? median(timed) : null,
    max: timed.length ? Math.max(...timed) : null,
  };
}

export function floorAptText(floor: string | null, apartment: string | null): string {
  const level = floor ? `სართ. ${floor}` : "სართ. —";
  const apt = apartment ? `ბინა ${apartment}` : "ბინა —";
  return `${level} / ${apt}`;
}
