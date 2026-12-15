import { normalizeProject } from "./brand";
import {
  bookingCommentText,
  bookingFacts,
  displayPersonName,
  isBookedStage,
  medianNumber,
  SLA_STATUS_LABEL,
  tbilisiDay,
  type AccessProfile,
  type BookingFacts,
  type HistoryStamp,
} from "./domain";
import type { SalesData } from "./types";

export type BookingRow = BookingFacts & {
  id: number;
  project: string;
  floor: string | null;
  apartment: string | null;
  clientName: string | null;
  manager: string;
  stageName: string;
  stageId: string;
  reservationDeadline: string | null;
  commentStored: string | null;
  /** მიმდინარე უწყვეტი ჯავშნის სერიის დასაწყისი. დღეების რაოდენობა ამით არ ითვლება. */
  streakStart: string | null;
  /** booking_sla:<deal_id>:<თბილისის დღე>. დღეების რაოდენობა გასაღებში არ შედის. */
  key: string;
};

export type BookingNotice = {
  id: number;
  project: string;
  floor: string | null;
  apartment: string | null;
  stageName: string;
  days: number;
  manager: string;
  streakStart: string | null;
  key: string;
};

const NOTIFICATION_KEY_RE = /^[a-z][a-z0-9_]*(:[A-Za-z0-9_.-]+)+$/;

function stampMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00+04:00`) : Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function inSalesPipeline(row: HistoryStamp): boolean {
  return row.category_id == null || row.category_id === 0;
}

/**
 * მიმდინარე უწყვეტი ჯავშნის დასაწყისი: Pipeline 0-ის ბოლო არაჯავშნის ეტაპის შემდეგ
 * ყველაზე ადრეული დაჯავშნილი ეტაპი. ისტორია არ არის → booked_at.
 * სამ დაჯავშნილ ეტაპს შორის გადასვლა სერიას არ წყვეტს.
 */
export function bookingStreakStart(history: HistoryStamp[], bookedAt: string | null): string | null {
  const rows = history.filter(inSalesPipeline);
  if (!rows.length) return bookedAt;
  let latestNonBooked: number | null = null;
  for (const row of rows) {
    if (isBookedStage(row.stage_id)) continue;
    const at = stampMs(row.created_time);
    if (at === null) continue;
    if (latestNonBooked === null || at > latestNonBooked) latestNonBooked = at;
  }
  let earliest: { at: string; t: number } | null = null;
  for (const row of rows) {
    if (!isBookedStage(row.stage_id)) continue;
    const at = stampMs(row.created_time);
    if (at === null) continue;
    if (latestNonBooked !== null && at <= latestNonBooked) continue;
    if (!earliest || at < earliest.t) earliest = { at: row.created_time, t: at };
  }
  return earliest?.at ?? bookedAt;
}

/** სტაბილური გასაღები. დღეების რაოდენობა არ შედის, ამიტომ იგივე სერია წაუკითხავად აღარ ბრუნდება. */
export function notificationKey(dealId: number, streakStart: string | null | undefined): string {
  const day = streakStart ? tbilisiDay(streakStart) : "";
  const key = day ? `booking_sla:${dealId}:${day}` : `booking_sla:${dealId}:nodate`;
  if (key.length > 120 || !NOTIFICATION_KEY_RE.test(key)) return `booking_sla:${dealId}:nodate`;
  return key;
}

export function buildBookingRows(
  data: Pick<SalesData, "deals" | "history" | "stages" | "settings">,
  now: string | number | Date = Date.now(),
): BookingRow[] {
  const stages = new Map(data.stages.map((stage) => [stage.id, stage]));
  const history = new Map<number, HistoryStamp[]>();
  for (const row of data.history) {
    if (row.category_id != null && row.category_id !== 0) continue;
    const item: HistoryStamp = { stage_id: row.stage_id, created_time: row.created_time, category_id: row.category_id ?? 0 };
    const list = history.get(row.deal_id);
    if (list) list.push(item);
    else history.set(row.deal_id, [item]);
  }
  const rows: BookingRow[] = [];
  for (const deal of data.deals) {
    if ((deal.category_id ?? 0) !== 0) continue;
    const dealHistory = history.get(deal.id) ?? [];
    const facts = bookingFacts({
      categoryId: deal.category_id,
      stageId: deal.stage_id,
      bookedAt: deal.booked_at,
      bookingComment: deal.booking_comment,
      history: dealHistory,
      dateModify: deal.date_modify,
      stageName: (id) => stages.get(id)?.name ?? id,
      stageSemantics: (id) => stages.get(id)?.semantics ?? null,
      now,
    });
    if (!facts.active && !facts.bookedAt) continue;
    const streakStart = bookingStreakStart(dealHistory, facts.bookedAt);
    rows.push({
      ...facts,
      streakStart,
      key: notificationKey(deal.id, streakStart),
      id: deal.id,
      project: normalizeProject(deal.project_raw, data.settings.project_aliases),
      floor: deal.floor,
      apartment: deal.apartment || deal.apartment_no,
      clientName: deal.contact_name,
      manager: deal.assigned_name || "—",
      stageName: stages.get(deal.stage_id)?.name ?? deal.stage_id,
      stageId: deal.stage_id,
      reservationDeadline: deal.reservation_deadline ?? null,
      commentStored: deal.booking_comment ?? null,
    });
  }
  return rows;
}

export function bookingKpis(rows: BookingRow[]) {
  const active = rows.filter((row) => row.active);
  const exited = rows.filter((row) => !row.active && row.nextStageDays !== null).map((row) => row.nextStageDays as number);
  return {
    active: active.length,
    breach: active.filter((row) => row.sla === "breach").length,
    ok: active.filter((row) => row.sla === "ok").length,
    medianNext: medianNumber(exited),
    legacy: active.filter((row) => row.legacy).length,
  };
}

/** აქტიური ჯავშანი, რომელსაც 7 კალენდარულ დღეზე მეტი გავიდა. */
export function bookingBreachNotices(rows: BookingRow[]): BookingNotice[] {
  return rows
    .filter((row) => row.active && row.sla === "breach" && row.daysInBooking !== null)
    .map((row) => ({
      id: row.id,
      project: row.project,
      floor: row.floor,
      apartment: row.apartment,
      stageName: row.stageName,
      days: row.daysInBooking as number,
      manager: row.manager,
      streakStart: row.streakStart,
      key: row.key,
    }))
    .sort((a, b) => b.days - a.days || a.id - b.id);
}

function floorApt(floor: string | null, apartment: string | null) {
  const level = floor ? `სართ. ${floor}` : "სართ. —";
  const apt = apartment ? `№ ${apartment}` : "№ —";
  return `${level} / ${apt}`;
}

/** CSV/Excel სტრიქონები. კლიენტი იფარება, როცა პერსონალური მონაცემი გამორთულია. */
export function bookingCsvRows(
  rows: BookingRow[],
  profile: AccessProfile | null | undefined,
  commentOf?: (row: BookingRow) => string | null,
): (string | number | null)[][] {
  const header = ["Deal ID", "პროექტი", "სართული / ბინა", "კლიენტი", "მენეჯერი", "ეტაპი", "ჯავშნის თარიღი", "ჯავშნის დღეები", "SLA სტატუსი", "რეზერვაციის ვადა", "შემდეგ ეტაპზე გადასვლის დრო", "exit_type", "ძველი ჯავშანი", "კომენტარი"];
  return [
    header,
    ...rows.map((row) => [
      row.id,
      row.project,
      floorApt(row.floor, row.apartment),
      displayPersonName(profile, row.clientName),
      row.manager,
      row.stageName,
      row.bookedAt ? tbilisiDay(row.bookedAt) : "",
      row.daysInBooking,
      row.sla ? SLA_STATUS_LABEL[row.sla] : "",
      row.reservationDeadline ?? "",
      row.nextStageDays,
      row.exitType ?? "",
      row.legacy ? "ძველი ჯავშანი" : "",
      bookingCommentText(commentOf ? commentOf(row) : row.commentStored),
    ]),
  ];
}
