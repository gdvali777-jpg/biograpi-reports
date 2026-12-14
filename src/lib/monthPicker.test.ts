import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoMonthlyKpis, listDigitalMonths } from "./digitalSales";
import { marketingMonthGroups, marketingMonthOptions, monthBounds, OPEN_COHORT_NOTE } from "./marketingPeriod";
import { buildMonthGroups, currentMonthKey, monthDayRange } from "./monthPicker";
import { salesPeriodRange, salesQueryFromDays } from "./salesRange";

const JAN_2027 = new Date("2027-01-01T00:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(JAN_2027);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("თვის ამრჩევი 2027-01-01-ზე", () => {
  it("ნოემბერი და დეკემბერი 2026 ჩანს, იანვარი მიმდინარეა, მომავალი თვე არ არის, წლები კლებადია", () => {
    const groups = buildMonthGroups(new Date());
    expect(currentMonthKey()).toBe("2027-01");
    expect(groups.map((group) => group.year)).toEqual(["2027", "2026"]);
    expect(groups[0]?.months.map((month) => month.value)).toEqual(["2027-01"]);
    expect(groups[0]?.months[0]?.current).toBe(true);
    expect(groups[1]?.months.map((month) => month.value).slice(0, 2)).toEqual(["2026-12", "2026-11"]);
    const values = groups.flatMap((group) => group.months.map((month) => month.value));
    expect(values).toContain("2026-11");
    expect(values).toContain("2026-12");
    expect(values.some((value) => value > "2027-01")).toBe(false);
    expect(values.filter((value) => value.startsWith("2027-"))).toEqual(["2027-01"]);
    expect(groups[1]?.months.every((month) => !month.current)).toBe(true);

    const marketing = marketingMonthOptions();
    expect(marketing.map((option) => option.value)).toContain("2026-11");
    expect(marketing.map((option) => option.value)).toContain("2026-12");
    expect(marketing.filter((option) => option.open).map((option) => option.value)).toEqual(["2027-01"]);
    expect(marketing.find((option) => option.value === "2027-01")?.label).toContain(OPEN_COHORT_NOTE);
    expect(marketing.find((option) => option.value === "2026-11")?.label).toBe("ნოემბერი 2026");
    expect(marketing.some((option) => option.value > "2027-01")).toBe(false);
    expect(marketingMonthGroups().map((group) => group.year)).toEqual(["2027", "2026"]);

    const digital = listDigitalMonths();
    expect(digital).toContain("2026-11-01");
    expect(digital).toContain("2026-12-01");
    expect(digital[digital.length - 1]).toBe("2027-01-01");
    expect(digital.some((month) => month > "2027-01-01")).toBe(false);
    const kpis = demoMonthlyKpis();
    expect(kpis.find((row) => row.month === "2027-01-01")?.dataSource).toBe("live");
    expect(kpis.find((row) => row.month === "2026-12-01")?.dataSource).toBe("snapshot");
    expect(kpis.find((row) => row.month === "2026-11-01")?.dataSource).toBe("snapshot");
  });

  it("ნოემბერი 2026 იგივე ჩათვლით საზღვრებს იძლევა, რაც დღეს", () => {
    const [from, to] = monthDayRange("2026-11");
    expect([from, to]).toEqual(["2026-11-01", "2026-11-30"]);
    expect(salesPeriodRange("2026-11")).toEqual([from, to]);
    expect(monthBounds("2026-11")).toEqual({ from, to });
    expect(salesQueryFromDays(from, to, true)).toEqual({
      from: "2026-11-01T00:00:00+04:00",
      to: "2026-11-30T23:59:59.999+04:00",
      includeActiveBooked: true,
    });
  });

  it("ჩატვირთული თვეების მომავალს აგდებს და პირველ მონაცემამდე არ იწყება", () => {
    const groups = buildMonthGroups(new Date(), {
      present: ["2026-11-01", "2026-12-01", "2027-05-01"],
      valueFor: (key) => `${key}-01`,
    });
    const values = groups.flatMap((group) => group.months.map((month) => month.value));
    expect(values).toEqual(["2027-01-01", "2026-12-01", "2026-11-01"]);
    expect(groups.map((group) => group.year)).toEqual(["2027", "2026"]);
  });

  it("2026-ის დეკემბერში სია ისევ იანვრიდან დეკემბრამდეა", () => {
    const now = new Date("2026-12-13T08:00:00Z");
    expect(listDigitalMonths(now)).toEqual([
      "2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01", "2026-05-01", "2026-06-01",
      "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01",
    ]);
    const rows = demoMonthlyKpis(now);
    expect(rows).toHaveLength(12);
    expect(rows.find((row) => row.month === "2026-12-01")?.dataSource).toBe("live");
    expect(rows.find((row) => row.month === "2026-11-01")?.dataSource).toBe("snapshot");
  });
});
