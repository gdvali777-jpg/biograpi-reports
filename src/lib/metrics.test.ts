import { describe, expect, it } from "vitest";
import { enrich, funnel } from "./metrics";
import { UNSPECIFIED_SOURCE } from "./sourceFilter";
import { makeCalendar } from "./worktime";
import { normalizeProject } from "./brand";
import { SalesData, Stage } from "./types";

const st = (id: string, grp: Stage["grp"], sort: number): Stage => ({ id, name: id, grp, sort, category_id: 0, semantics: "P", color: null, grp_locked: false });
const t = (s: string) => new Date(s + "+04:00").toISOString();

const base: SalesData = {
  stages: [st("NEW", "lead", 1), st("ACT", "active", 2), st("BOOK", "booked", 3), st("WON", "contracted", 4), st("LOSE", "lost", 5)],
  deals: [], history: [], products: [], tasks: [], holidays: [], fieldMap: [],
  settings: { work_schedule: { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 }, cycle_start_group: "active", sync: { categories: [0], since: "2026-01-01" }, source_groups: {}, project_aliases: {}, bitrix_portal_url: "" },
};
const deal = (id: number, stage: string, created: string): any => ({ id, stage_id: stage, date_create: t(created), date_modify: t(created), project_raw: "Hisni", source_name: "ზარი" });

describe("Lead / Cycle Time", () => {
  it("წარმატებული გარიგება: Lead = შექმნა→კონტრაქტი, Cycle = აქტიური→კონტრაქტი", () => {
    const data = { ...base, deals: [deal(1, "WON", "2026-12-07T12:00:00")], history: [
      { id: 1, deal_id: 1, stage_id: "NEW", type_id: 1, created_time: t("2026-12-07T12:00:00") },
      { id: 2, deal_id: 1, stage_id: "ACT", type_id: 2, created_time: t("2026-12-08T10:00:00") },
      { id: 3, deal_id: 1, stage_id: "BOOK", type_id: 2, created_time: t("2026-12-11T17:00:00") },
      { id: 4, deal_id: 1, stage_id: "WON", type_id: 2, created_time: t("2026-12-14T12:00:00") },
    ] };
    const [d] = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
    expect(d.outcome).toBe("won");
    // ორშ 12–18 (6) + სამ–პარ (4×8=32) + ორშ 10–12 (2) = 40 სთ
    expect(d.leadMin).toBe(40 * 60);
    // სამ 10:00 → ორშ 12:00 = 4×8 + 2 = 34 სთ
    expect(d.cycleMin).toBe(34 * 60);
    expect(d.segments.map((s) => s.minutes)).toEqual([360, 31 * 60, 3 * 60, 0]);
    expect(d.maxRank).toBe(4);
  });

  it("ღია გარიგება — დღემდე; Cycle არ დაწყებულა", () => {
    const data = { ...base, deals: [deal(2, "NEW", "2026-12-07T17:00:00")], history: [{ id: 5, deal_id: 2, stage_id: "NEW", type_id: 1, created_time: t("2026-12-07T17:00:00") }] };
    const [d] = enrich(data, makeCalendar(), Date.parse(t("2026-12-08T11:00:00")));
    expect(d.outcome).toBe("open");
    expect(d.leadMin).toBe(120);
    expect(d.cycleMin).toBeNull();
  });

  it("წაგებული ჯავშნის შემდეგ ფანელში მაინც ჯავშნად ითვლება", () => {
    const data = { ...base, deals: [deal(3, "LOSE", "2026-12-07T10:00:00")], history: [
      { id: 6, deal_id: 3, stage_id: "NEW", type_id: 1, created_time: t("2026-12-07T10:00:00") },
      { id: 7, deal_id: 3, stage_id: "BOOK", type_id: 2, created_time: t("2026-12-07T14:00:00") },
      { id: 8, deal_id: 3, stage_id: "LOSE", type_id: 2, created_time: t("2026-12-08T10:00:00") },
    ] };
    const all = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
    expect(all[0].outcome).toBe("lost");
    expect(all[0].leadMin).toBe(480);
    expect(funnel(all)).toEqual({ leads: 1, active: 1, booked: 1, contracted: 0 });
  });
});

describe("წყაროს ნორმალიზება enrich-ში", () => {
  it("source_name იჭრება, ცარიელი ერთ ვარიანტად იკეცება და არხი წყარო არ ხდება", () => {
    const data = {
      ...base,
      settings: { ...base.settings, source_groups: { "ზარი": "ცხელი" } },
      deals: [
        { ...deal(1, "NEW", "2026-12-07T12:00:00"), source_name: "  ზარი ", channel: "FB", info_channel: "Insta" },
        { ...deal(2, "NEW", "2026-12-07T12:00:00"), source_name: null, channel: "ზარი", info_channel: "ზარი" },
        { ...deal(3, "NEW", "2026-12-07T12:00:00"), source_name: "   ", channel: null, info_channel: null },
        { ...deal(4, "NEW", "2026-12-07T12:00:00"), source_name: "UNKNOWN_ID", channel: "Web", info_channel: null },
      ],
    };
    const all = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
    expect(all.map((d) => d.source)).toEqual(["ზარი", UNSPECIFIED_SOURCE, UNSPECIFIED_SOURCE, "UNKNOWN_ID"]);
    expect(all[0].sourceGroup).toBe("ცხელი");
    expect(all[1].channelLabel).toBe("ზარი");
    expect(all[1].source).toBe(UNSPECIFIED_SOURCE);
    expect(all[3].sourceGroup).toBe("სხვა");
  });
});

describe("პროექტის ნორმალიზება", () => {
  it.each([
    ["HISNI", "HISNI"], ["Hisni", "HISNI"], ["Gardani Real estate", "GARDANI"], ["Matiani-real estate-new", "MATIANI"],
    ["Mozaika PreSale", "MOZAIKA"], ["LIBRETO", "LIBRETTO"], ["after_hours,Gardani", "GARDANI"], ["CHANTANI", "CHANTAN"],
    ["after_hours,Sakeni,Matiani", "რამდენიმე პროექტი"], [null, "(არ არის მითითებული)"], ["after_hours", "(არ არის მითითებული)"],
  ])("%s → %s", (raw, out) => expect(normalizeProject(raw as any)).toBe(out));
});
