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
