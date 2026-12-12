import { describe, expect, it } from "vitest";
import { buildBookingRows } from "./bookingSla";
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
  isLegacyStuckBooking,
  nextStageAfterBooking,
  resolveBookedAt,
  slaStatus,
  undatedDealListFilter,
} from "./domain";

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
    expect(filter.STAGE_ID).toEqual(["30", "31", ...BOOKED_STAGE_IDS]);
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
    expect(byId.get(71014)).toMatchObject({ active: true, daysInBooking: 30, sla: "breach", nextStageDays: null });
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
