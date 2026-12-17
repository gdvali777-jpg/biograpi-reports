import { describe, expect, it } from "vitest";
import { enrich } from "./metrics";
import { isSaleAtClose, monthCloseCutoff, openCloseDate } from "./monthClose";
import { makeCalendar } from "./worktime";
import { SalesData, Stage } from "./types";

const st = (id: string, name: string, grp: Stage["grp"], sort: number): Stage => ({ id, name, grp, sort, category_id: 0, semantics: "P", color: null, grp_locked: false });
const t = (s: string) => new Date(s + "+04:00").toISOString();

const base: SalesData = {
  stages: [
    st("NEW", "ახალი", "lead", 10), st("UC_71FU45", "აქტიური მოლაპარაკება", "active", 20),
    st("UC_CJOUU6", "ბინის დაჯავშნა", "booked", 40), st("UC_TDFF5K", "გადასამოწმებელი ხელშეკრულება", "contracted", 80),
    st("WON", "დასრულება", "contracted", 100), st("LOSE", "წაგება", "lost", 110),
  ],
  deals: [], history: [], products: [], tasks: [], holidays: [], fieldMap: [],
  settings: { work_schedule: { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 }, cycle_start_group: "active", sync: { categories: [0], since: "2026-01-01" }, source_groups: {}, project_aliases: {}, bitrix_portal_url: "" },
};
const deal = (id: number, stage: string, created: string, contract: string | null): any => ({ id, stage_id: stage, category_id: 0, date_create: t(created), date_modify: t(created), project_raw: "Hisni", source_name: "ზარი", contract_date: contract });
const h = (id: number, deal_id: number, stage_id: string, at: string) => ({ id, deal_id, stage_id, type_id: 2, created_time: t(at) });

describe("Lead / Cycle — „გადასამოწმებელ ხელშეკრულებამდე“", () => {
  it("Lead და Cycle ჩერდება გადასამოწმებელზე, შემდეგი ეტაპები აღარ ითვლება", () => {
    const data = { ...base, deals: [deal(1, "WON", "2026-12-07T12:00:00", "2026-12-14")], history: [
      h(1, 1, "NEW", "2026-12-07T12:00:00"), h(2, 1, "UC_71FU45", "2026-12-08T10:00:00"),
      h(3, 1, "UC_TDFF5K", "2026-12-14T12:00:00"), h(4, 1, "WON", "2026-12-18T12:00:00"),
    ] };
    const [d] = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
    expect(d.contractAt).toBe(Date.parse(t("2026-12-14T12:00:00")));
    expect(d.leadMin).toBe(40 * 60);
    expect(d.cycleMin).toBe(34 * 60);
  });

  it("bookedAt — პირველი შესვლა დაჯავშნის ჯგუფში ან მის შემდეგ", () => {
    const data = { ...base, deals: [deal(2, "UC_TDFF5K", "2026-11-20T12:00:00", null)], history: [
      h(5, 2, "NEW", "2026-11-20T12:00:00"), h(6, 2, "UC_CJOUU6", "2026-12-02T11:00:00"), h(7, 2, "UC_TDFF5K", "2026-12-05T11:00:00"),
    ] };
    const [d] = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
    expect(d.bookedAt).toBe(Date.parse(t("2026-12-02T11:00:00")));
  });
});

describe("თვის დახურვა (7 რიცხვი)", () => {
  it("დახურვის მომენტი — მომდევნო თვის 7-ის ბოლო, დეკემბრისთვის — იანვარი", () => {
    expect(monthCloseCutoff("2026-11-03")).toBe(Date.parse("2026-12-07T23:59:59.999+04:00"));
    expect(monthCloseCutoff("2026-12-31")).toBe(Date.parse("2027-01-07T23:59:59.999+04:00"));
  });

  const now = Date.parse(t("2026-12-17T12:00:00"));
  const run = (stage: string, contract: string, hist: ReturnType<typeof h>[]) =>
    enrich({ ...base, deals: [deal(9, stage, "2026-11-01T12:00:00", contract)], history: hist }, makeCalendar(), now)[0];

  it("7-მდე გაყიდვის ეტაპზე გადასული — წინა თვის გაყიდვაა", () => {
    const d = run("UC_TDFF5K", "2026-11-28", [h(1, 9, "NEW", "2026-11-01T12:00:00"), h(2, 9, "UC_TDFF5K", "2026-12-05T15:00:00")]);
    expect(isSaleAtClose(d, now)).toBe(true);
  });

  it("8 რიცხვის შემდეგ გადასული — დახურულ თვეში აღარ ითვლება", () => {
    const d = run("UC_TDFF5K", "2026-11-28", [h(1, 9, "NEW", "2026-11-01T12:00:00"), h(2, 9, "UC_TDFF5K", "2026-12-08T10:00:00")]);
    expect(isSaleAtClose(d, now)).toBe(false);
  });

  it("დახურვის შემდეგ წაგებული — დახურულ თვეში რჩება", () => {
    const d = run("LOSE", "2026-11-20", [h(1, 9, "NEW", "2026-11-01T12:00:00"), h(2, 9, "UC_TDFF5K", "2026-11-20T12:00:00"), h(3, 9, "LOSE", "2026-12-10T12:00:00")]);
    expect(isSaleAtClose(d, now)).toBe(true);
  });

  it("7-მდე გაუქმებული — ხელშეკრულების თვეში გაყიდვად რჩება (გაუქმება გაყიდვას არ აკლებს)", () => {
    const d = run("30", "2026-11-28", [h(1, 9, "NEW", "2026-11-01T12:00:00"), h(2, 9, "UC_TDFF5K", "2026-11-28T12:00:00"), h(3, 9, "30", "2026-12-03T12:00:00")]);
    expect(isSaleAtClose(d, now)).toBe(true);
  });

  it("იმავე, ჯერ დაუხურავ თვეში გაუქმებული — გაყიდვად რჩება", () => {
    const d = run("30", "2026-12-03", [h(1, 9, "NEW", "2026-11-01T12:00:00"), h(2, 9, "UC_TDFF5K", "2026-12-03T12:00:00"), h(3, 9, "30", "2026-12-10T12:00:00")]);
    expect(isSaleAtClose(d, now)).toBe(true);
  });

  it("ისტორიის გარეშე ძველი გარიგება — ამჟამინდელი ეტაპით", () => {
    const d = run("WON", "2026-03-10", []);
    expect(isSaleAtClose(d, now)).toBe(true);
  });

  it("დაუხურავი თვე — ამჟამინდელი ეტაპით", () => {
    const d = run("UC_TDFF5K", "2026-12-10", [h(1, 9, "NEW", "2026-11-01T12:00:00"), h(2, 9, "UC_TDFF5K", "2026-12-11T12:00:00")]);
    expect(isSaleAtClose(d, now)).toBe(true);
    expect(openCloseDate("2026-12-31", now)).toBe("2027-01-07");
    expect(openCloseDate("2026-11-30", now)).toBeNull();
  });
});
