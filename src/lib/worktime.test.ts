import { describe, expect, it } from "vitest";
import { makeCalendar, workMinutes, fmtWork } from "./worktime";

const cal = makeCalendar();
// თბილისის დრო (+04:00)
const t = (s: string) => new Date(s + "+04:00").getTime();

describe("workMinutes (ორშ–პარ 10:00–18:00, UTC+4)", () => {
  it("ერთი სამუშაო დღის შიგნით", () => {
    expect(workMinutes(t("2026-12-07T11:00:00"), t("2026-12-07T13:30:00"), cal)).toBe(150);
  });
  it("სამუშაო საათების გარეთ დაწყება/დასრულება იჭრება", () => {
    expect(workMinutes(t("2026-12-07T08:00:00"), t("2026-12-07T20:00:00"), cal)).toBe(480);
  });
  it("ღამე არ ითვლება", () => {
    expect(workMinutes(t("2026-12-07T17:00:00"), t("2026-12-08T11:00:00"), cal)).toBe(120);
  });
  it("შაბათ-კვირა არ ითვლება (პარ 17:00 → ორშ 11:00 = 2 სთ)", () => {
    expect(workMinutes(t("2026-12-11T17:00:00"), t("2026-12-14T11:00:00"), cal)).toBe(120);
  });
  it("მთლიანად შაბათ-კვირას = 0", () => {
    expect(workMinutes(t("2026-12-12T10:00:00"), t("2026-12-13T18:00:00"), cal)).toBe(0);
  });
  it("სრული კვირა = 5 × 8 სთ", () => {
    expect(workMinutes(t("2026-12-07T00:00:00"), t("2026-12-14T00:00:00"), cal)).toBe(2400);
  });
  it("დასვენების დღე გამოიკლება", () => {
    const c2 = makeCalendar(undefined, ["2026-12-08"]);
    expect(workMinutes(t("2026-12-07T00:00:00"), t("2026-12-14T00:00:00"), c2)).toBe(1920);
  });
  it("UTC-ში შენახული დრო სწორად გადაიყვანება (06:00Z = 10:00 თბილისი)", () => {
    expect(workMinutes(Date.parse("2026-12-07T06:00:00Z"), Date.parse("2026-12-07T07:00:00Z"), cal)).toBe(60);
  });
  it("უკუღმა ინტერვალი = 0", () => {
    expect(workMinutes(t("2026-12-08T11:00:00"), t("2026-12-07T11:00:00"), cal)).toBe(0);
  });
  it("ფორმატი: 1 დღე = 8 სთ", () => {
    expect(fmtWork(480 + 150, cal)).toBe("1 დღე 2 სთ 30 წთ");
    expect(fmtWork(2400, cal, true)).toBe("5 დღე");
  });
});

describe("workMinutes (სწრაფი) = დღე-დღე ვერსია", () => {
  it("შემთხვევით 3000 შუალედზე ემთხვევა, დასვენების დღეებით და მის გარეშე", async () => {
    const { makeCalendar, workMinutes, workMinutesSlow } = await import("./worktime");
    let seed = 7;
    const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const cals = [
      makeCalendar(),
      makeCalendar(undefined, ["2026-01-01", "2026-01-02", "2026-01-07", "2026-03-03", "2026-05-26", "2026-08-28", "2026-12-31"]),
      makeCalendar({ days: [1, 2, 3, 4, 5, 6], start: "09:30", end: "19:15", tz_offset_min: 240 }, ["2026-04-17"]),
    ];
    const base = Date.parse("2025-12-01T00:00:00Z");
    for (let k = 0; k < 3000; k++) {
      const cal = cals[k % cals.length];
      const a = base + Math.floor(r() * 400 * 864e5);
      const b = a + Math.floor((r() < 0.3 ? r() * 2 : r() * 300) * 864e5);
      expect(Math.abs(workMinutes(a, b, cal) - workMinutesSlow(a, b, cal))).toBeLessThan(1e-6);
    }
  });
});

describe("fmtWork — სამუშაო დღე, რომელიც სრულ საათზე არ მთავრდება", () => {
  it("10:00–18:30 განრიგზე 600 წთ = 1 დღე 1 სთ 30 წთ", () => {
    const halfHour = makeCalendar({ days: [1, 2, 3, 4, 5], start: "10:00", end: "18:30", tz_offset_min: 240 }, []);
    expect(halfHour.dayMinutes).toBe(510);
    expect(fmtWork(600, halfHour)).toBe("1 დღე 1 სთ 30 წთ");
    expect(fmtWork(510 + 30, halfHour)).toBe("1 დღე 30 წთ");
  });
});
