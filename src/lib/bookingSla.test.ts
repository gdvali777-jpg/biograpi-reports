import { describe, expect, it } from "vitest";
import { bookingBreachNotices, bookingCsvRows, bookingKpis, bookingStreakStart, buildBookingRows, notificationKey } from "./bookingSla";
import { demoSalesData } from "./demo";
import {
  BOOKED_STAGE_IDS,
  DEFAULT_BOOKING_COMMENT,
  LEGACY_STUCK_DEAL_IDS,
  bitrixStageHistoryFilter,
  bookingCommentText,
  bookingExitType,
  bookingFacts,
  calendarDaysBetween,
  canSeeReport,
  defaultGrants,
  isLegacyStuckBooking,
  nextStageAfterBooking,
  resolveBookedAt,
  slaStatus,
  tbilisiDay,
  undatedDealListFilter,
} from "./domain";
import { neutralizeSpreadsheetFormula, toCsv } from "./format";
import type { Deal, HistoryRow, SalesData, Stage } from "./types";

const booked = (stageId: string, created: string, categoryId = 0) => ({ stage_id: stageId, created_time: created, category_id: categoryId });

describe("booked_at — ისტორია, შემდეგ ორი UF ველი", () => {
  it("სამივე ეტაპიდან იღებს ყველაზე ადრეულს და UF-ს არ ურევს", () => {
    const at = resolveBookedAt({
      categoryId: 0,
      history: [
        booked("UC_CJOUU6", "2026-03-02T10:00:00+04:00"),
        booked("UC_5MVO1H", "2026-02-01T08:00:00+04:00"),
        booked("UC_VBOXJO", "2026-02-08T08:00:00+04:00"),
        booked("NEW", "2026-01-01T08:00:00+04:00"),
      ],
      fallbackPrimary: "2025-01-01",
      fallbackSecondary: "2024-01-01",
    });
    expect(at).toBe("2026-02-01T08:00:00+04:00");
  });

  it("ისტორია არ არის — ჯერ UF_CRM_1763463082411, მერე UF_CRM_1689172429932", () => {
    expect(resolveBookedAt({
      categoryId: 0,
      history: [],
      fallbackPrimary: "2026-04-01",
      fallbackSecondary: "2025-01-01",
    })).toBe("2026-04-01T00:00:00+04:00");
    expect(resolveBookedAt({
      categoryId: 0,
      history: [],
      fallbackPrimary: "",
      fallbackSecondary: "15.06.2025",
    })).toBe("2025-06-15T00:00:00+04:00");
    expect(resolveBookedAt({ categoryId: 0, history: [], fallbackPrimary: null, fallbackSecondary: null })).toBeNull();
  });

  it("შიდა გადასვლა და ხელახალი შესვლა booked_at-ს წინ არ წევს", () => {
    expect(resolveBookedAt({
      categoryId: 0,
      existingBookedAt: "2026-01-10T10:00:00+04:00",
      history: [
        booked("UC_CJOUU6", "2026-01-10T10:00:00+04:00"),
        booked("NEW", "2026-02-01T10:00:00+04:00"),
        booked("UC_VBOXJO", "2026-03-01T10:00:00+04:00"),
      ],
    })).toBe("2026-01-10T10:00:00+04:00");
    expect(resolveBookedAt({
      categoryId: 0,
      existingBookedAt: "2026-01-10T10:00:00+04:00",
      history: [booked("UC_VBOXJO", "2026-03-01T10:00:00+04:00")],
      fallbackPrimary: "2026-04-01",
    })).toBe("2026-01-10T10:00:00+04:00");
  });

  it("უფრო ადრეული ისტორია უკვე ჩაწერილ გვიან თარიღს ასწორებს", () => {
    expect(resolveBookedAt({
      categoryId: 0,
      existingBookedAt: "2026-05-01T10:00:00+04:00",
      history: [booked("UC_CJOUU6", "2026-02-01T10:00:00+04:00")],
    })).toBe("2026-02-01T10:00:00+04:00");
  });

  it("Pipeline 0-ის გარეთ booked_at არ ითვლება", () => {
    expect(resolveBookedAt({
      categoryId: 3,
      history: [booked("UC_CJOUU6", "2026-01-01T00:00:00Z", 3)],
      fallbackPrimary: "2026-02-02",
      existingBookedAt: "2026-01-01T00:00:00Z",
    })).toBeNull();
  });
});

describe("7 დღიანი SLA — კალენდარული დღე, თბილისი", () => {
  it("7 დღე OK-ია, 8 დღე დარღვევაა", () => {
    const start = "2026-12-01T10:00:00+04:00";
    expect(calendarDaysBetween(start, "2026-12-08T22:00:00+04:00")).toBe(7);
    expect(slaStatus(7)).toBe("ok");
    expect(calendarDaysBetween(start, "2026-12-09T00:30:00+04:00")).toBe(8);
    expect(slaStatus(8)).toBe("breach");
    expect(slaStatus(0)).toBe("ok");
  });

  it("თბილისის შუაღამე UTC-ის 7 დღეს დარღვევად აქცევს", () => {
    // 04 დეკ 23:30 → 12 დეკ 00:30 თბილისი = 8 დღე. UTC კალენდრით იგივე წერტილები 7 დღე იქნებოდა.
    const days = calendarDaysBetween("2026-12-04T19:30:00Z", "2026-12-11T20:30:00Z");
    expect(days).toBe(8);
    expect(slaStatus(days)).toBe("breach");
    expect(slaStatus(7)).toBe("ok");
  });
});

describe("შემდეგი ეტაპი და გასვლის ტიპი", () => {
  const history = [
    booked("UC_71FU45", "2026-01-01T10:00:00+04:00"),
    booked("UC_CJOUU6", "2026-01-05T10:00:00+04:00"),
    booked("UC_VBOXJO", "2026-01-08T10:00:00+04:00"),
    booked("WON", "2026-01-12T10:00:00+04:00"),
  ];

  it("სამ დაჯავშნილ ეტაპს შორის გადასვლა გასვლა არ არის", () => {
    const exit = nextStageAfterBooking("2026-01-05T10:00:00+04:00", history);
    expect(exit?.stageId).toBe("WON");
    expect(calendarDaysBetween("2026-01-05T10:00:00+04:00", exit!.at)).toBe(7);
    expect(bookingExitType("WON", "დასრულება", "S")).toBe("contracted");
    expect(bookingExitType("1", "ფასი", "F")).toBe("lost");
    expect(bookingExitType("UC_71FU45", "აქტიური მოლაპარაკება", "P")).toBe("back");
    expect(bookingExitType("51", "მომლოდინეთა სია", "F")).toBe("other");
  });

  it("აქტიურ ჯავშანს გასვლის დღეები არ აქვს, ძველი ჩარჩენილი კი მონიშნულია", () => {
    const active = bookingFacts({
      categoryId: 0,
      stageId: "UC_VBOXJO",
      history,
      now: "2026-01-10T12:00:00+04:00",
    });
    expect(active.active).toBe(true);
    expect(active.nextStageDays).toBeNull();
    expect(active.exitType).toBeNull();
    expect(active.daysInBooking).toBe(5);
    expect(isLegacyStuckBooking(true, "2025-11-02T10:00:00+04:00")).toBe(true);
    expect(isLegacyStuckBooking(false, "2025-11-02T10:00:00+04:00")).toBe(false);
    expect(isLegacyStuckBooking(true, "2026-01-02T10:00:00+04:00")).toBe(false);
  });
});

describe("კომენტარის ნაგულისხმევი ტექსტი", () => {
  it("ცარიელი კომენტარი არის „შეთანხმებულია ჯავშნის ხანგრძლივობა“", () => {
    expect(DEFAULT_BOOKING_COMMENT).toBe("შეთანხმებულია ჯავშნის ხანგრძლივობა");
    expect(bookingCommentText(null)).toBe("შეთანხმებულია ჯავშნის ხანგრძლივობა");
    expect(bookingCommentText("   ")).toBe("შეთანხმებულია ჯავშნის ხანგრძლივობა");
    expect(bookingCommentText("კლიენტი ითხოვს 10 დღეს")).toBe("კლიენტი ითხოვს 10 დღეს");
  });
});

describe("სინქი ძველ ჯავშანს თარიღით აღარ ჭრის", () => {
  it("აქტიური ჯავშანი და 30/31 DATE_CREATE-ის გარეშე მოდის", () => {
    const filter = undatedDealListFilter(0);
    expect(filter[">=DATE_CREATE"]).toBeUndefined();
    expect(filter[">=DATE_MODIFY"]).toBeUndefined();
    expect(filter.CATEGORY_ID).toEqual([0]);
    expect(filter.STAGE_ID).toEqual(["30", "31", ...BOOKED_STAGE_IDS, "UC_JZUOYF"]);
    for (const id of LEGACY_STUCK_DEAL_IDS) expect(id).toBeGreaterThan(0);
  });

  it("45265-ის ისტორიას CREATED_TIME-ის ზღვარი არ აქვს", () => {
    const filter = bitrixStageHistoryFilter({ cursorId: 0, ownerId: 45265, sinceIso: "2026-01-01T00:00:00+04:00" });
    expect(filter.OWNER_ID).toBe(45265);
    expect(filter[">=CREATED_TIME"]).toBeUndefined();
    expect(bitrixStageHistoryFilter({ cursorId: 9, sinceIso: "2026-01-01T00:00:00+04:00" })[">=CREATED_TIME"]).toBe("2026-01-01T00:00:00+04:00");
  });
});

describe("სადემონსტრაციო ჯავშნები", () => {
  const now = new Date("2026-12-12T16:00:00Z");
  const rows = buildBookingRows(demoSalesData(now.getTime()), now);
  const byId = new Map(rows.map((row) => [row.id, row]));

  it("7 დღე OK-ია, 8 დღე დარღვევაა, ხელახალი შესვლა თარიღს არ ანულებს", () => {
    expect(byId.get(71002)).toMatchObject({ active: true, daysInBooking: 7, sla: "ok" });
    expect(byId.get(71011)).toMatchObject({ active: true, daysInBooking: 8, sla: "breach" });
    expect(byId.get(71003)?.daysInBooking).toBe(0);
    expect(byId.get(71014)).toMatchObject({ active: true, daysInBooking: 30, sla: "breach", nextStageDays: null, key: "booking_sla:71014:2026-12-10" });
    expect(byId.get(71012)?.daysInBooking).toBe(21);
  });

  it("2025-ის ჩარჩენილს ბეჯი აქვს, გასულს — გასვლის ტიპი და დღეები", () => {
    expect(byId.get(45265)?.legacy).toBe(true);
    expect(byId.get(63303)?.legacy).toBe(true);
    expect(byId.get(63449)?.legacy).toBe(true);
    expect(byId.get(45265)?.comment).toBe("შეთანხმებულია ჯავშნის ხანგრძლივობა");
    expect(byId.get(71001)?.comment).toBe("კლიენტი ითხოვს 10 დღეს");
    expect(byId.get(72001)).toMatchObject({ active: false, exitType: "contracted", nextStageDays: 14, legacy: false });
    expect(byId.get(72002)).toMatchObject({ exitType: "lost", nextStageDays: 9 });
    expect(byId.get(72003)).toMatchObject({ exitType: "back", nextStageDays: 6 });
    expect(byId.get(72004)).toMatchObject({ exitType: "other", nextStageDays: 9 });
  });
});

describe("booking_sla წვდომა", () => {
  it("სუპერ ადმინი, აღმასრულებელი და ხელმძღვანელი ხედავს, დამკვირვებელი არა", () => {
    expect(canSeeReport({ email: "admin@biograpi.ge", role: "super_admin", active: true, reports: [] }, "booking_sla")).toBe(true);
    const executive = defaultGrants("executive");
    expect(canSeeReport({ email: "executive@biograpi.ge", role: "executive", active: true, reports: executive.reports }, "booking_sla")).toBe(true);
    expect(canSeeReport({ email: "executive@biograpi.ge", role: "executive", active: true, reports: ["overview"] }, "booking_sla")).toBe(false);
    const head = defaultGrants("department_head");
    expect(canSeeReport({ email: "head@biograpi.ge", role: "department_head", active: true, reports: head.reports }, "booking_sla")).toBe(true);
    expect(canSeeReport({ email: "head@biograpi.ge", role: "department_head", active: true, reports: ["deals"] }, "booking_sla")).toBe(false);
    const viewer = defaultGrants("viewer");
    expect(viewer.reports.includes("booking_sla")).toBe(false);
    expect(canSeeReport({ email: "viewer@biograpi.ge", role: "viewer", active: true, reports: viewer.reports }, "booking_sla")).toBe(false);
  });
});

function stage(id: string, name: string, grp: Stage["grp"], semantics: string | null = "P", category = 0): Stage {
  return { id, name, grp, sort: 1, category_id: category, semantics, color: null, grp_locked: false };
}

function deal(partial: Partial<Deal> & Pick<Deal, "id" | "stage_id" | "category_id">): Deal {
  return {
    title: `გარიგება #${partial.id}`, type_id: null, source_id: null, source_name: null, channel: null, project_raw: "HISNI",
    block: null, floor: "5", apartment_no: "12", apartment: "12", apt_type: null,
    area: null, sq_m: null, price_sqm: null, total_price: null, price: null, amount: null, currency: null,
    assigned_by_id: null, assigned_name: "მენეჯერი ა", contact_id: null, contact_name: "ნინო ბერიძე",
    comments: null, utm_source: null, utm_campaign: null,
    date_create: "2026-11-01T06:00:00.000Z", date_modify: "2026-12-01T06:00:00.000Z", closedate: null, closed: false,
    contract_date: null, contract_cancel_date: null, change_date: null,
    personal_id: "01001000123", info_channel: null, commission: null, cancel_commission: null, cancel_penalty: null, cancel_type: null,
    product_type: null, changed_deal_id: null, change_type: null, deal_type: "other",
    ...partial,
  };
}

describe("buildBookingRows, KPI და შეტყობინებები", () => {
  const now = "2026-12-12T12:00:00+04:00";
  const data: Pick<SalesData, "deals" | "history" | "stages" | "settings"> = {
    stages: [
      stage("UC_CJOUU6", "ბინის დაჯავშნა", "booked"),
      stage("1", "ფასი", "lost", "F"),
      stage("C3:WON", "დასრულება", "aftersale", "S", 3),
    ],
    settings: {
      work_schedule: { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 },
      cycle_start_group: "active",
      sync: { categories: [0, 3, 4], since: "2026-01-01" },
      source_groups: {},
      project_aliases: {},
      bitrix_portal_url: "",
    },
    deals: [
      deal({ id: 1, category_id: 0, stage_id: "UC_CJOUU6", booked_at: "2026-12-05T10:00:00+04:00" }),
      deal({ id: 2, category_id: 0, stage_id: "UC_CJOUU6", booked_at: "2026-12-04T10:00:00+04:00", booking_comment: "=cmd|'/c calc'!A0" }),
      deal({ id: 3, category_id: 0, stage_id: "1", booked_at: "2026-11-01T10:00:00+04:00" }),
      deal({ id: 4, category_id: 3, stage_id: "UC_CJOUU6", booked_at: "2025-06-01T10:00:00+04:00", contact_name: "After Sale" }),
      deal({ id: 5, category_id: 4, stage_id: "UC_CJOUU6", booked_at: "2025-06-01T10:00:00+04:00", contact_name: "Pipeline 4" }),
    ],
    history: [
      { id: 1, deal_id: 1, stage_id: "UC_CJOUU6", category_id: 0, type_id: 2, created_time: "2026-12-05T10:00:00+04:00" },
      { id: 2, deal_id: 2, stage_id: "UC_CJOUU6", category_id: 0, type_id: 2, created_time: "2026-12-04T10:00:00+04:00" },
      { id: 3, deal_id: 3, stage_id: "UC_CJOUU6", category_id: 0, type_id: 2, created_time: "2026-11-01T10:00:00+04:00" },
      { id: 4, deal_id: 3, stage_id: "C3:WON", category_id: 3, type_id: 2, created_time: "2026-11-02T10:00:00+04:00" },
      { id: 5, deal_id: 3, stage_id: "1", category_id: 0, type_id: 2, created_time: "2026-11-10T10:00:00+04:00" },
      { id: 6, deal_id: 4, stage_id: "UC_CJOUU6", category_id: 3, type_id: 2, created_time: "2025-06-01T10:00:00+04:00" },
    ] as HistoryRow[],
  };
  const rows = buildBookingRows(data, now);
  const byId = new Map(rows.map((row) => [row.id, row]));

  it("მილსადენი 3 და 4 არ შედის, სხვა მილსადენის ისტორია გასვლას არ ცვლის", () => {
    expect([...byId.keys()].sort()).toEqual([1, 2, 3]);
    expect(byId.get(1)).toMatchObject({ active: true, daysInBooking: 7, sla: "ok" });
    expect(byId.get(2)).toMatchObject({ active: true, daysInBooking: 8, sla: "breach" });
    expect(byId.get(3)).toMatchObject({ active: false, exitType: "lost", exitStageId: "1" });
  });

  it("KPI და ზარი მხოლოდ აქტიურ 7 დღეზე მეტ ჯავშანს თვლის დარღვევად", () => {
    expect(bookingKpis(rows)).toMatchObject({ active: 2, breach: 1, ok: 1, legacy: 0 });
    const notices = bookingBreachNotices(rows);
    expect(notices.map((item) => item.id)).toEqual([2]);
    expect(notices[0].days).toBe(8);
  });

  it("CSV ფარავს კლიენტს და ფორმულას ბრჭყალს უსვამს", () => {
    const hidden = { email: "viewer@biograpi.ge", role: "viewer", active: true, can_view_pii: false, reports: ["booking_sla"], modules: ["sales"] };
    const sheet = bookingCsvRows([byId.get(2)!], hidden);
    expect(sheet[1][3]).toBe("ნ. ბ.");
    expect(sheet[1][3]).not.toBe("ნინო ბერიძე");
    const csv = toCsv(sheet);
    expect(csv).toContain("ნ. ბ.");
    expect(csv).not.toContain("ნინო ბერიძე");
    expect(csv).toContain("'=cmd|'/c calc'!A0");
    expect(csv).not.toMatch(/(^|,)=cmd/);
    expect(neutralizeSpreadsheetFormula("=1+1")).toBe("'=1+1");
    expect(neutralizeSpreadsheetFormula("+1")).toBe("'+1");
    expect(neutralizeSpreadsheetFormula("-1")).toBe("'-1");
    expect(neutralizeSpreadsheetFormula("@sum")).toBe("'@sum");
    expect(neutralizeSpreadsheetFormula("\t=1")).toBe("'\t=1");
    expect(neutralizeSpreadsheetFormula("\r=1")).toBe("'\r=1");
    expect(neutralizeSpreadsheetFormula("შეთანხმებულია ჯავშნის ხანგრძლივობა")).toBe("შეთანხმებულია ჯავშნის ხანგრძლივობა");
  });
});

const KEY_RE = /^[a-z][a-z0-9_]*(:[A-Za-z0-9_.-]+)+$/;

describe("ნოტიფიკაციის გასაღები — სერია, არა დღეების რაოდენობა", () => {
  const historyOf = (steps: { stage: string; at: string; category?: number }[]) =>
    steps.map((step) => ({ stage_id: step.stage, created_time: step.at, category_id: step.category ?? 0 }));

  function rowsAt(now: string, history: ReturnType<typeof historyOf>, dealId = 11, bookedAt = "2026-12-01T10:00:00+04:00") {
    const data: Pick<SalesData, "deals" | "history" | "stages" | "settings"> = {
      stages: [stage("UC_5MVO1H", "ბეს შეთანხმება", "booked"), stage("UC_CJOUU6", "ბინის დაჯავშნა", "booked"), stage("UC_VBOXJO", "ხელშეკრულების გაფორმება", "booked"), stage("UC_71FU45", "აქტიური", "active")],
      settings: {
        work_schedule: { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 },
        cycle_start_group: "active",
        sync: { categories: [0], since: "2026-01-01" },
        source_groups: {},
        project_aliases: {},
        bitrix_portal_url: "",
      },
      deals: [deal({ id: dealId, category_id: 0, stage_id: "UC_CJOUU6", booked_at: bookedAt })],
      history: history.map((row, index) => ({ id: index + 1, deal_id: dealId, type_id: 2, ...row })) as HistoryRow[],
    };
    return buildBookingRows(data, now);
  }

  it("დღე 8-დან დღე 30-მდე გასაღები იგივე რჩება", () => {
    const history = historyOf([
      { stage: "UC_71FU45", at: "2026-11-20T10:00:00+04:00" },
      { stage: "UC_5MVO1H", at: "2026-12-01T10:00:00+04:00" },
    ]);
    const start = bookingStreakStart(history, "2026-12-01T10:00:00+04:00");
    const key = notificationKey(11, start);
    const day8 = rowsAt("2026-12-09T12:00:00+04:00", history)[0];
    const day30 = rowsAt("2026-12-31T12:00:00+04:00", history)[0];
    expect(day8.daysInBooking).toBe(8);
    expect(day30.daysInBooking).toBe(30);
    expect(day8.sla).toBe("breach");
    expect(day30.sla).toBe("breach");
    expect(day8.key).toBe(key);
    expect(day30.key).toBe(key);
    expect(key).toBe("booking_sla:11:2026-12-01");
    expect(bookingKpis([day8]).breach).toBe(1);
    expect(bookingKpis([day30]).breach).toBe(1);
  });

  it("სხვა გარიგებას სხვა გასაღები აქვს", () => {
    const start = "2026-02-01T08:00:00+04:00";
    const left = notificationKey(1, start);
    const right = notificationKey(2, start);
    expect(left).toBe("booking_sla:1:2026-02-01");
    expect(right).toBe("booking_sla:2:2026-02-01");
    expect(left).not.toBe(right);
  });

  it("ჯავშნიდან გასვლა და ხელახალი შესვლა ახალ გასაღებს იძლევა, დღეები კი პირველი booked_at-იდან რჩება", () => {
    const history = historyOf([
      { stage: "UC_71FU45", at: "2026-11-01T10:00:00+04:00" },
      { stage: "UC_CJOUU6", at: "2026-11-11T10:00:00+04:00" },
      { stage: "UC_71FU45", at: "2026-11-21T10:00:00+04:00" },
      { stage: "UC_CJOUU6", at: "2026-12-09T10:00:00+04:00" },
    ]);
    const bookedAt = "2026-11-11T10:00:00+04:00";
    const firstOnly = history.slice(0, 2);
    expect(notificationKey(7, bookingStreakStart(firstOnly, bookedAt))).toBe("booking_sla:7:2026-11-11");
    expect(notificationKey(7, bookingStreakStart(history, bookedAt))).toBe("booking_sla:7:2026-12-09");
    const row = rowsAt("2026-12-11T10:00:00+04:00", history, 7, bookedAt)[0];
    expect(row.daysInBooking).toBe(30);
    expect(row.sla).toBe("breach");
    expect(row.streakStart).toBe("2026-12-09T10:00:00+04:00");
    expect(row.key).toBe("booking_sla:7:2026-12-09");
    expect(bookingKpis([row])).toMatchObject({ active: 1, breach: 1, ok: 0 });
    expect(bookingBreachNotices([row]).map((item) => item.key)).toEqual(["booking_sla:7:2026-12-09"]);
    expect(bookingFacts({
      categoryId: 0,
      stageId: "UC_CJOUU6",
      bookedAt,
      history,
      now: "2026-12-11T10:00:00+04:00",
    }).daysInBooking).toBe(30);
  });

  it("სამ დაჯავშნილ ეტაპს შორის გადასვლა გასაღებს არ ცვლის", () => {
    const moved = historyOf([
      { stage: "UC_5MVO1H", at: "2026-02-01T08:00:00+04:00" },
      { stage: "UC_CJOUU6", at: "2026-02-08T08:00:00+04:00" },
      { stage: "UC_VBOXJO", at: "2026-02-15T08:00:00+04:00" },
    ]);
    const stayed = moved.slice(0, 1);
    expect(bookingStreakStart(moved, null)).toBe("2026-02-01T08:00:00+04:00");
    expect(notificationKey(4, bookingStreakStart(moved, null))).toBe(notificationKey(4, bookingStreakStart(stayed, null)));
    expect(notificationKey(4, bookingStreakStart(moved, null))).toBe("booking_sla:4:2026-02-01");
  });

  it("ისტორიის გარეშე სერია booked_at-ზე ეცემა", () => {
    expect(bookingStreakStart([], "2026-04-01T00:00:00+04:00")).toBe("2026-04-01T00:00:00+04:00");
    expect(notificationKey(9, bookingStreakStart([], "2026-04-01"))).toBe("booking_sla:9:2026-04-01");
    expect(tbilisiDay("2026-04-01")).toBe("2026-04-01");
  });

  it("გასაღები CHECK-ის ფორმატშია და 120 სიმბოლოს არ აჭარბებს", () => {
    const keys = [
      notificationKey(11, "2026-12-01T10:00:00+04:00"),
      notificationKey(2, "2026-02-01T08:00:00+04:00"),
      "booking_sla:71014:2026-12-10",
    ];
    for (const key of keys) {
      expect(key).toMatch(KEY_RE);
      expect(key.length).toBeLessThanOrEqual(120);
    }
  });
});
