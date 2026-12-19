import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canSeeModule, canSeeReport, defaultGrants, REPORT_MODULE } from "./domain";
import {
  RECONSTRUCTED_NOTE,
  applyDigitalFilters,
  assembleMonth,
  buildChannelBlock,
  buildJunkBlock,
  buildKpis,
  buildSourceBlock,
  callbackCallout,
  callbackLeadCount,
  canCommentDigitalDelta,
  canOpenDigitalSales,
  canRefreezeDigital,
  classifyInfo,
  classifySource,
  defaultDigitalMonth,
  deltaBanner,
  extractChangeTimestamp,
  freezeBadge,
  funnelBreakdown,
  funnelChart,
  makeDigitalDeal,
  metricSheet,
  normalizeDelta,
  qualityChart,
  qualityLabels,
  qualityOf,
  shareChart,
  trendChart,
  velocityChart,
  weekdaySpan,
  withHistoryTimestamps,
  type DigitalDeal,
  type MonthlyKpi, ALL_PROJECT_LABEL, digitalShare, projectSplit, splitInsight } from "./digitalSales";

function deal(partial: Partial<DigitalDeal> & { deal_id: number }): DigitalDeal {
  return makeDigitalDeal(partial);
}

function kpi(partial: Partial<MonthlyKpi> & { month: string }): MonthlyKpi {
  return {
    dataSource: "snapshot",
    isReconstructed: true,
    deltaCount: 0,
    cTotal: 0,
    cDig: 0,
    dADig: 0,
    fADig: 0,
    hADig: 0,
    dBDig: 0,
    fBDig: 0,
    hBDig: 0,
    jTotal: 0,
    jDig: 0,
    hATotal: 0,
    junkDig: 0,
    trashDig: 0,
    ...partial,
  };
}

const sample: DigitalDeal[] = [
  deal({ deal_id: 1, source_id: "UC_N44GW4", source_label: "Fb leads", info_channel: "FB", project_raw: "HISNI", in_c: true, in_d_a: true, in_f_a: true, in_h_a: true, in_d_b: true, in_f_b: false, in_h_b: false, in_j: true }),
  deal({ deal_id: 2, source_id: "CALLBACK", info_channel: "FB", project_raw: "HISNI", in_c: true, in_d_a: true, in_f_a: false, in_d_b: false, in_f_b: true, is_junk: true, junk_stage: "21" }),
  deal({ deal_id: 3, source_id: "CALLBACK", source_label: "სხვა ლეიბლი", info_channel: null, in_c: true }),
  deal({ deal_id: 4, source_id: "CALL", source_label: "ზარი [FB]", info_channel: "FB", in_c: true, in_d_a: true, in_f_a: true, in_h_a: true, in_f_b: true, in_h_b: true }),
  deal({ deal_id: 5, source_id: "UC_639V7Z", source_label: "ბროკერი", info_channel: "FB", in_c: true, in_j: true }),
  deal({ deal_id: 6, source_id: "", info_channel: null, in_c: true, is_junk: true, junk_stage: "UC_HESNDI" }),
  deal({ deal_id: 7, source_id: "14", source_label: "Solo", info_channel: "Solo", in_c: true }),
  deal({ deal_id: 8, source_id: "21", source_label: "WhatsApp", info_channel: "ვებ-გვერდი", project_raw: "GARDANI", in_c: true, in_d_a: true, is_junk: true, junk_stage: "1" }),
];

describe("კლასიფიკაცია და CALLBACK", () => {
  it("CALLBACK და ჰიბრიდული ზარი ციფრულია, Solo და ბროკერი+FB კი არა", () => {
    expect(classifySource("CALLBACK", null)).toBe("digital");
    expect(classifySource("CALL", "FB")).toBe("digital");
    // GD 18.12.2026: Web - 2027 Banner — წყაროდაც და არხადაც დიჯიტალი
    expect(classifySource("24", null)).toBe("digital");
    expect(classifyInfo("Web - 2027 Banner")).toBe("digital");
    expect(classifySource("CALL", "Web - 2027 Banner")).toBe("digital");
    expect(classifySource("CALL", "Solo")).toBe("excluded");
    expect(classifySource("14", "Solo")).toBe("excluded");
    expect(classifySource("", "FB")).toBe("unknown");
    expect(classifySource("UC_639V7Z", "FB")).toBe("non_digital");
    expect(classifyInfo("FB")).toBe("digital");
    expect(classifyInfo(null)).toBe("unknown");
    expect(classifyInfo("Solo")).toBe("excluded");
    expect(classifyInfo("საბროკერო კომპანია")).toBe("non_digital");
  });
});

describe("რეჟიმი A / B და KPI", () => {
  it("Mode B ცვლის F/H-ს და CALLBACK რჩება დიჯიტალ ლიდებში", () => {
    const a = buildKpis(sample, "A");
    const b = buildKpis(sample, "B");
    expect(a.cDig).toBe(5);
    expect(a.cTotal).toBe(8);
    // deal 2 Trash-შია (21): C-ში რჩება, D/F/H-დან ამოვარდა (GD 18.12.2026)
    expect(a.f).toBe(2);
    expect(b.f).toBe(1);
    expect(a.h).toBe(2);
    expect(b.h).toBe(1);
    expect(a.d).toBe(3);
    expect(b.d).toBe(1);
    expect(a.jDig).toBe(1);
    expect(a.jTotal).toBe(2);
    expect(a.jShare).toBeCloseTo(0.5);
    expect(a.cShare).toBeCloseTo(5 / 8);
  });

  it("scope „ყველა“: ყველა წყარო ითვლება, წილი კი ისევ ნამდვილი დიჯიტალი / სულ", () => {
    const all = buildKpis(sample, "A", "all");
    expect(all.cDig).toBe(8);
    expect(all.jDig).toBe(2);
    expect(all.jDigital).toBe(1);
    expect(all.jShare).toBeCloseTo(0.5);
    expect(all.d).toBe(3); // Trash (deal 2) D-ში აღარ ითვლება
    expect(buildKpis(sample, "A", "digital")).toEqual(buildKpis(sample, "A"));
    expect(funnelChart(sample, "A", "source", "all")[0].value).toBe(8);
    expect(funnelChart(sample, "A", "source", "digital")[0].value).toBe(5);
    expect(velocityChart(sample, "channel", "all").reduce((n, r) => n + r.n, 0)).toBeGreaterThanOrEqual(velocityChart(sample, "channel").reduce((n, r) => n + r.n, 0));
    expect(qualityChart(sample, 8, "all").reduce((n, r) => n + r.total, 0)).toBe(8);
    expect(buildJunkBlock(sample, undefined, "all").find((r) => r.kind === "total")?.count).toBe(3);
    expect(funnelBreakdown(sample, "A", "source", 20, "all").reduce((n, r) => n + r.c, 0)).toBe(8);
  });

  it("ნულზე გაყოფა ცარიელია", () => {
    const empty = buildKpis([], "A");
    expect(empty.cShare).toBeNull();
    expect(empty.fOfD).toBeNull();
    expect(empty.jShare).toBeNull();
  });
});

describe("ცხრილის ბლოკები", () => {
  it("ბლოკი 1 უკუკავშირს ცალკე სტრიქონად და ჯამის წარწერად აჩვენებს", () => {
    const rows = buildSourceBlock(sample, "A");
    const callback = rows.find((row) => row.name === "უკუკავშირი");
    const sub = rows.find((row) => row.kind === "subtotal");
    const total = rows.find((row) => row.kind === "total");
    expect(callback?.section).toBe("digital");
    expect(callback?.c).toBe(2);
    expect(callbackLeadCount(sample)).toBe(2);
    expect(sub?.name).toBe("დიჯიტალ წყაროების ჯამი");
    expect(sub?.note).toBe(callbackCallout(2));
    expect(sub?.c).toBe(5);
    expect(rows.find((row) => row.name === "ბროკერი")?.section).toBe("other");
    expect(rows.find((row) => row.name === "უცნობი")?.section).toBe("other");
    expect(total?.c).toBe(8);
    expect(total?.j).toBe(2);
    expect(metricSheet(rows)[0][0]).toBe("სახელი");
    expect(metricSheet(rows).some((row) => String(row[0]).includes("მათ შორის უკუკავშირი: 2"))).toBe(true);
  });

  it("ბლოკი 2 არხით დამოუკიდებელია — ბროკერი+FB ციფრულ არხში შედის", () => {
    const rows = buildChannelBlock(sample, "A");
    const fb = rows.find((row) => row.name === "FB" && row.kind === "row");
    const sub = rows.find((row) => row.kind === "subtotal");
    expect(fb?.section).toBe("digital");
    expect(fb?.c).toBe(4);
    expect(sub?.name).toBe("დიჯიტალ არხების ჯამი");
    expect(sub?.note).toBeNull();
    expect(rows.find((row) => row.name === "უცნობი")?.section).toBe("other");
    expect(rows.find((row) => row.kind === "total")?.c).toBe(8);
  });

  it("ბლოკი 3 ჯანქს დიჯიტალ ლიდების პროცენტით აჯგუფებს", () => {
    const rows = buildJunkBlock(sample);
    const trash = rows.find((row) => row.stage === "21");
    const total = rows.find((row) => row.kind === "total");
    expect(trash?.name).toContain("Trash");
    expect(trash?.count).toBe(1);
    expect(trash?.pctOfDigital).toBeCloseTo(1 / 5);
    expect(rows.find((row) => row.stage === "UC_HESNDI")).toBeUndefined();
    expect(total?.count).toBe(2);
  });

  it("ბლოკი 3 ეტაპს ქართული სახელით წერს და ერთნაირ ლეიბლს აერთიანებს", () => {
    const rows = buildJunkBlock([
      deal({ deal_id: 1, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "2" }),
      deal({ deal_id: 2, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "3" }),
      deal({ deal_id: 3, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "24" }),
      deal({ deal_id: 4, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "51" }),
      deal({ deal_id: 5, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "UC_HESNDI" }),
      deal({ deal_id: 6, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "99" }),
    ]);
    expect(rows.find((row) => row.name === "ცუდი ადგილმდებარეობა")?.count).toBe(1);
    expect(rows.find((row) => row.name === "დასრულების ვადები")?.count).toBe(1);
    expect(rows.find((row) => row.name === "კომენტარი")?.count).toBe(1);
    expect(rows.find((row) => row.name === "მაუდის მომლოდინეთა სია")?.count).toBe(1);
    expect(rows.find((row) => row.name === "მიიღო ზოგადი ინფორმაცია")?.count).toBe(1);
    expect(rows.some((row) => row.name === "24" || row.name === "UC_HESNDI" || row.name === "99")).toBe(false);
    const merged = buildJunkBlock([
      deal({ deal_id: 7, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "2" }),
      deal({ deal_id: 8, source_id: "UC_N44GW4", in_c: true, is_junk: true, junk_stage: "99" }),
    ], { "99": "ცუდი ადგილმდებარეობა" });
    expect(merged.find((row) => row.name === "ცუდი ადგილმდებარეობა")?.count).toBe(2);
    expect(qualityLabels().hesndi).toBe("მიიღო ზოგადი ინფორმაცია");
    expect(qualityLabels({ UC_HESNDI: "ზოგადი ინფორმაცია" }).hesndi).toBe("ზოგადი ინფორმაცია");
  });

  it("ფილტრი პროექტზე KPI-ს ჭრის", () => {
    const filtered = applyDigitalFilters(sample, { project: "GARDANI", sources: [], channel: "" });
    expect(filtered.map((row) => row.deal_id)).toEqual([8]);
    expect(buildKpis(filtered, "A").cDig).toBe(1);
  });
});

describe("ოთხი ჩარტი", () => {
  it("ძაბრი ცარიელ და ნულოვან წინა საფეხურზე არ იყოფა", () => {
    const steps = funnelChart(sample, "A", "source");
    expect(steps.map((step) => step.value)).toEqual([5, 3, 2, 2, 1]); // Trash (deal 2) D-დან ამოვარდა
    expect(steps[0].pctOfPrev).toBeNull();
    expect(steps[1].pctOfPrev).toBeCloseTo(3 / 5);
    const empty = funnelChart([], "B");
    expect(empty.every((step) => step.value === 0)).toBe(true);
    expect(empty[1].pctOfPrev).toBeNull();
    const stalled = funnelChart([deal({ deal_id: 1, source_id: "CALLBACK", in_c: true })], "A");
    expect(stalled[1].pctOfPrev).toBe(0);
    expect(stalled[2].pctOfPrev).toBeNull();
    expect(funnelBreakdown(sample, "A", "source").some((row) => row.name === "უკუკავშირი")).toBe(true);
    expect(funnelBreakdown([], "A", "info")).toEqual([]);
  });

  it("Digital Share და ტრენდი ნულოვან J-ზე წილს არ თვლის", () => {
    const rows = [
      kpi({ month: "2026-11-01", jDig: 31, jTotal: 324, cDig: 1447, fADig: 93, hADig: 41, deltaCount: 79, dataSource: "snapshot" }),
      kpi({ month: "2026-12-01", dataSource: "live", isReconstructed: false, jDig: 0, jTotal: 0, cDig: 4 }),
    ];
    const share = shareChart(rows);
    expect(share[0].share).toBeCloseTo(31 / 324);
    expect(share[1].share).toBeNull();
    const trend = trendChart(rows, "A");
    expect(trend[0].j).toBe(31);
    expect(trend[0].delta).toBe(79);
    expect(trend[1].open).toBe(true);
    expect(trend[1].label).toContain("ღია");
    expect(trendChart(rows, "B")[0].f).toBe(0);
  });

  it("ხარისხის ბაკეტები ერთმანეთს არ ფარავს", () => {
    const rows = [
      deal({ deal_id: 1, source_id: "UC_N44GW4", source_label: "Fb leads", in_c: true, in_j: true, is_junk: true, junk_stage: "21" }),
      deal({ deal_id: 2, source_id: "CALLBACK", in_c: true, is_junk: true, junk_stage: "21" }),
      deal({ deal_id: 3, source_id: "CALLBACK", in_c: true, is_junk: true, junk_stage: "UC_HESNDI" }),
      deal({ deal_id: 4, source_id: "21", source_label: "WhatsApp", in_c: true, is_junk: true, junk_stage: "1" }),
      deal({ deal_id: 5, source_id: "WEBFORM", source_label: "CRM ფორმა", in_c: true }),
      deal({ deal_id: 6, source_id: "UC_639V7Z", in_c: true, is_junk: true, junk_stage: "21" }),
    ];
    expect(qualityOf(rows[0])).toBe("converted");
    expect(qualityOf(rows[1])).toBe("trash");
    expect(qualityOf(rows[2])).toBe("hesndi");
    expect(qualityOf(rows[3])).toBe("other");
    expect(qualityOf(rows[4])).toBe("active");
    expect(qualityOf(rows[5])).toBeNull();
    const chart = qualityChart(rows);
    const callback = chart.find((row) => row.name === "უკუკავშირი");
    expect(callback?.trash).toBe(1);
    expect(callback?.hesndi).toBe(1);
    expect(qualityChart([])).toEqual([]);
  });

  it("სიჩქარე იცავს null, უარყოფით და outlier თარიღებს", () => {
    expect(weekdaySpan("2026-01-02", "2026-01-05")).toBe(1);
    expect(weekdaySpan("2026-01-05", "2026-01-02")).toBeNull();
    const direct = deal({
      deal_id: 1, source_id: "UC_N44GW4", class_source: "digital", in_j: true, in_c: true,
      info_channel: "FB", project_raw: "HISNI",
      date_create: "2026-11-01T10:00:00+04:00", t4: null, contract_date: "2026-11-04",
    });
    const negative = deal({
      deal_id: 2, source_id: "CALLBACK", class_source: "digital", in_j: true, in_c: true,
      info_channel: "Insta", project_raw: "HISNI",
      date_create: "2026-11-01T10:00:00+04:00", t4: "2026-11-10T10:00:00+04:00", contract_date: "2026-11-01",
    });
    const slow = deal({
      deal_id: 3, source_id: "21", class_source: "digital", in_j: true,
      info_channel: "ვებ-გვერდი", project_raw: "GARDANI",
      date_create: "2026-01-01T00:00:00+04:00", t4: "2026-01-01T00:00:00+04:00", contract_date: "2026-08-01",
    });
    const broken = deal({ deal_id: 4, source_id: "WEBFORM", class_source: "digital", in_j: true, date_create: "not-a-date", t4: "also-bad", contract_date: null });
    const byChannel = velocityChart([direct, negative, slow, broken], "channel");
    const fb = byChannel.find((row) => row.name === "FB");
    const insta = byChannel.find((row) => row.name === "Insta");
    expect(fb?.n).toBe(1);
    expect(fb?.leadToBooking.missing).toBe(1);
    expect(fb?.leadToContract.median).toBe(3);
    expect(insta?.bookingToContract.negative).toBe(1);
    expect(insta?.bookingToContract.average).toBeNull();
    const web = byChannel.find((row) => row.name === "ვებ-გვერდი");
    expect(web?.leadToContract.outliers).toBe(1);
    expect(web?.leadToContract.median).not.toBeNull();
    expect(web?.leadToBooking.median).toBe(0);
    expect(velocityChart([broken], "project")[0].leadToContract.missing).toBe(1);
    expect(velocityChart([deal({ deal_id: 9, in_j: true, class_source: "non_digital" })], "channel")).toEqual([]);
  });
});

describe("ბეჯი, დელტა და უფლება", () => {
  it("აღდგენილ თვეს აქვს ბეჯი და შენიშვნა მიმდინარე ატრიბუტებზე", () => {
    const badge = freezeBadge({ dataSource: "snapshot", isReconstructed: true, cutoffAt: "2026-12-07T20:00:00Z" });
    expect(badge.kind).toBe("reconstructed");
    expect(badge.title).toBe("აღდგენილი");
    expect(badge.detail).toBe("07.12.2026-ის ჩათვლით");
    expect(badge.note).toBe(RECONSTRUCTED_NOTE);
    expect(badge.note).toContain("ეტაპების ისტორი");
    expect(badge.note).not.toContain("deal_stage_history");
    expect(freezeBadge({ dataSource: "snapshot", isReconstructed: false, cutoffAt: "2026-12-07T20:00:00Z" }).title).toBe("დაფრიზულია 07.12-ის ჩათვლით");
    expect(freezeBadge({ dataSource: "live", isReconstructed: false, cutoffAt: null }).title).toBe("მიმდინარე (Live)");
    expect(defaultDigitalMonth([
      { month: "2026-11-01", dataSource: "snapshot" },
      { month: "2026-12-01", dataSource: "live" },
    ], new Date("2026-12-13T08:00:00Z"))).toBe("2026-12-01");
    // თბილისის დროით: 31.12 22:00 UTC უკვე იანვარია.
    expect(defaultDigitalMonth([], new Date("2026-12-31T22:00:00Z"))).toBe("2027-01-01");
  });

  it("დელტის ბანერი და ცვლილების დრო სკანირებისგან ცალკეა", () => {
    expect(deltaBanner([]).show).toBe(false);
    const text = deltaBanner([{ changeType: "CANCELLED" }, { changeType: "LATE_ADD" }]);
    expect(text.show).toBe(true);
    expect(text.text).toContain("2 გარიგება");
    expect(text.text).toContain("გაუქმება");
    expect(extractChangeTimestamp({ details: { changed_at: "2026-12-11T09:26:00Z" } })).toBe("2026-12-11T09:26:00.000Z");
    expect(extractChangeTimestamp({ changedAt: "2026-12-11T09:26:00Z" })).toBe("2026-12-11T09:26:00.000Z");
  });

  it("PR A-ის auto_comment_ka ხელშეკრულების და სკანის თარიღს changedAt-ში არ წერს", () => {
    const comments = [
      ["STAGE_OUT", "გარიგება #93544 გავიდა გაყიდულიდან (UC_41XZPE / 2026-11-25 → 30 / —); 2026-11-ის J მცირდება 1-ით."],
      ["LATE_ADD", "2026-11: გარიგება #100 დაემატა J-ს გაყინვის შემდეგ (WON / 2026-11-20)."],
      ["CONTRACT_DATE_CHANGED", "#93544: ხელშეკრულების თარიღი/ეტაპი UC_41XZPE / 2026-11-25 → 30 / 2026-12-01 (J −1)."],
      ["CANCELLED", "გარიგება #93544 გაუქმდა გაყინვის შემდეგ (ეტაპი 30); 2026-11-ის J მცირდება 1-ით."],
      ["DELETED", "#93544 წაიშალა Bitrix-დან / გავიდა Pipeline 0-დან (აღმოჩენილია 2026-12-12)."],
    ] as const;
    for (const [changeType, autoComment] of comments) {
      const row = normalizeDelta({
        id: 1,
        deal_id: 93544,
        change_type: changeType,
        metric: "J",
        auto_comment_ka: autoComment,
        new_value: "30 / 2026-11-25",
        detected_at: "2026-12-12T18:30:00Z",
      });
      expect(row.changedAt).toBeNull();
      expect(row.autoComment).toBe(autoComment);
    }
    const cancelled = normalizeDelta({
      id: 79, deal_id: 93544, change_type: "CANCELLED", metric: "J", new_value: "30 / —",
      auto_comment_ka: comments[3][1],
      detected_at: "2026-12-12T18:30:00Z",
    });
    const [fromHistory] = withHistoryTimestamps([cancelled], [
      { deal_id: 93544, stage_id: "UC_41XZPE", created_time: "2026-11-25T08:00:00Z" },
      { deal_id: 93544, stage_id: "30", created_time: "2026-12-11T09:26:00Z" },
    ]);
    expect(fromHistory.changedAt).toBe("2026-12-11T09:26:00Z");
    const [missing] = withHistoryTimestamps([cancelled], []);
    expect(missing.changedAt).toBeNull();
    const explicit = normalizeDelta({
      id: 2, deal_id: 100, change_type: "LATE_ADD",
      auto_comment_ka: comments[1][1],
      details: { changed_at: "2026-12-11T09:26:00Z" },
      detected_at: "2026-12-12T18:30:00Z",
    });
    expect(explicit.changedAt).toBe("2026-12-11T09:26:00.000Z");
    expect(withHistoryTimestamps([explicit], [{ deal_id: 100, stage_id: "WON", created_time: "2026-12-01T00:00:00Z" }])[0].changedAt).toBe("2026-12-11T09:26:00.000Z");
    const won = normalizeDelta({
      id: 8,
      deal_id: 50,
      change_type: "STAGE_OUT",
      auto_comment_ka: "გარიგება #50 გავიდა გაყიდულიდან (WON / 2026-01-31 → 30 / —); 2026-01-ის J მცირდება 1-ით.",
      new_value: "WON / 2026-01-31",
      detected_at: "2026-02-12T18:30:00Z",
    });
    expect(won.changedAt).toBeNull();
    expect(won.changedAt).not.toBe("2026-01-31");
    expect(withHistoryTimestamps([won], [{ deal_id: 50, stage_id: "30", created_time: "2026-02-10T08:00:00Z" }])[0].changedAt).toBe("2026-02-10T08:00:00Z");
    expect(withHistoryTimestamps([won], [])[0].changedAt).toBeNull();
  });

  it("კომენტარს წერს ადმინი, აღმასრულებელი და ხელმძღვანელი; ხელახლა ყინავს მხოლოდ ადმინი", () => {
    expect(canCommentDigitalDelta({ email: "executive@biograpi.ge", role: "executive", active: true })).toBe(true);
    expect(canCommentDigitalDelta({ email: "head@biograpi.ge", role: "department_head", active: true })).toBe(true);
    expect(canCommentDigitalDelta({ email: "admin@biograpi.ge", role: "admin", active: true })).toBe(true);
    expect(canCommentDigitalDelta({ email: "G.dvali@biograpi.ge", role: "viewer", active: false })).toBe(true);
    expect(canCommentDigitalDelta({ email: "viewer@biograpi.ge", role: "viewer", active: true })).toBe(false);
    expect(canRefreezeDigital({ email: "executive@biograpi.ge", role: "executive", active: true })).toBe(false);
    expect(canRefreezeDigital({ email: "head@biograpi.ge", role: "department_head", active: true })).toBe(false);
    expect(canRefreezeDigital({ email: "admin@biograpi.ge", role: "super_admin", active: true })).toBe(true);
    expect(REPORT_MODULE.digital_sales).toBe("marketing");
    expect(defaultGrants("viewer").modules).toEqual(["sales"]);
    expect(defaultGrants("department_head").modules).toEqual(["sales"]);
    expect(defaultGrants("viewer").reports).not.toContain("digital_sales");
    expect(defaultGrants("department_head").reports).not.toContain("digital_sales");
    expect(defaultGrants("executive").modules).toContain("marketing");
    expect(defaultGrants("executive").reports).toContain("digital_sales");
    expect(defaultGrants("viewer").reports).not.toContain("booking_sla");
    expect(canOpenDigitalSales({ email: "viewer@biograpi.ge", role: "viewer", active: true, modules: ["marketing"], reports: ["digital_sales"] })).toBe(true);
    expect(canOpenDigitalSales({ email: "viewer@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: ["digital_sales"] })).toBe(false);
    expect(canSeeReport({ email: "viewer@biograpi.ge", role: "viewer", active: true, modules: ["marketing"], reports: ["digital_sales"] }, "digital_sales")).toBe(true);
    expect(canSeeReport({ email: "viewer@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: ["digital_sales"] }, "digital_sales")).toBe(false);
    expect(canSeeReport({ email: "viewer@biograpi.ge", role: "viewer", active: true, reports: ["overview"] }, "digital_sales")).toBe(false);
    expect(canSeeModule({ email: "g.dvali@biograpi.ge", role: "viewer", active: false, modules: [] }, "marketing")).toBe(true);
    expect(canSeeReport({ email: "g.dvali@biograpi.ge", role: "viewer", active: false, reports: [] }, "digital_sales")).toBe(true);
    expect(canOpenDigitalSales({ email: "g.dvali@biograpi.ge", role: "viewer", active: false, modules: [], reports: [] })).toBe(true);
    expect(canOpenDigitalSales({ email: "dvaligaga@gmail.com", role: "super_admin", active: true, modules: [], reports: [] })).toBe(true);
    expect(canSeeModule({ email: "dvaligaga@gmail.com", role: "super_admin", active: true, modules: [] }, "marketing")).toBe(true);
  });

  it("ცარიელი თვეც ინარჩუნებს სნეპშოტის მეტას", () => {
    const packed = assembleMonth("2026-01-01", false, [], { id: 3, is_reconstructed: true, cutoff_at: "2026-02-07T20:00:00Z" });
    expect(packed.deals).toEqual([]);
    expect(freezeBadge(packed.meta).title).toBe("აღდგენილი");
    expect(assembleMonth("2026-11-01", true, [], { id: 4, is_reconstructed: true, cutoff_at: "2026-12-07T20:00:00Z" }).meta.dataSource).toBe("live");
  });
});

describe("მიგრაცია", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261213120000_add_digital_sales_report_permission.sql", import.meta.url), "utf8");
  const move = readFileSync(new URL("../../supabase/migrations/20261213160000_move_digital_sales_to_marketing.sql", import.meta.url), "utf8");

  it("digital_sales ემატება ნაგულისხმევ სიას და is_admin კომენტარის შემოწმებას", () => {
    expect(sql).toContain("array_append(reports, 'digital_sales')");
    expect(sql).toContain("not ('digital_sales' = any (coalesce(reports, '{}')))");
    expect(sql).toContain("'digital_sales'");
    expect(sql).toContain("g.dvali@biograpi.ge");
    expect(sql).toContain("public.is_admin()");
    expect(sql).toContain("'executive', 'department_head'");
    expect(sql).toContain("digital_sales_set_delta_comment");
  });

  it("digital_sales მარკეტინგის მოდულზე გადადის და ძველ მომხმარებელს marketing ემატება", () => {
    expect(move).toContain("has_module('marketing')");
    expect(move).toContain("has_report('digital_sales')");
    expect(move).not.toContain("has_module('sales')");
    expect(move).toContain("digital_sales_snapshots_read");
    expect(move).toContain("digital_sales_snapshot_deals_read");
    expect(move).toContain("digital_sales_snapshot_deltas_read");
    expect(move).toContain("digital_sales_month_deals(p_month date, p_live boolean default false)");
    expect(move).toContain("digital_sales_monthly_kpis(p_from date default '2026-01-01', p_to date default null)");
    expect(move).toContain("digital_sales_refreeze(p_month date)");
    expect(move).toContain("digital_sales_set_delta_comment(p_delta_id bigint, p_comment text)");
    expect(move).toContain("public.is_admin()");
    expect(move).toContain("security definer set search_path = public");
    expect(move).toContain("revoke all on function public.digital_sales_month_deals(date, boolean) from public, anon");
    expect(move).toContain("grant execute on function public.digital_sales_refreeze(date), public.digital_sales_set_delta_comment(bigint, text)");
    expect(move).toContain("to authenticated");
    expect(move).toContain("array_append(coalesce(modules, '{}'), 'marketing')");
    expect(move).toContain("'digital_sales' = any (coalesce(reports, '{}'))");
    expect(move).toContain("not ('marketing' = any (coalesce(modules, '{}')))");
    expect(move).not.toContain("profiles_protect_gdvali");
    expect(move).not.toContain("enforce_gdvali_super_admin");
  });

  it("ჩარტის ქვესათაური UC_HESNDI-ის ნაცვლად ეტაპის სახელს წერს", () => {
    const ui = readFileSync(new URL("../pages/sales/DigitalSales.tsx", import.meta.url), "utf8");
    expect(ui).toContain("Trash, მიიღო ზოგადი ინფორმაცია და სხვა ჯანქი ცალკეა.");
    expect(ui).not.toContain("UC_HESNDI და სხვა ჯანქი");
  });

  it("აჩერებს შენიშვნას sync_state-ის 20 საათიან ფანჯარაზე", () => {
    expect(sql).toContain("digital_sales_freeze_month");
    expect(sql).toContain("sync_state");
    expect(sql).toContain("sync_stale_forced");
    expect(sql).toContain("bitrix-sync-cont");
    expect(sql).toContain("20:00 UTC");
  });
});

describe("თვიური ტრენდი ყველა წყაროთი", () => {
  const row = { month: "2026-11-01", dataSource: "snapshot" as const, isReconstructed: false, deltaCount: 0, cTotal: 100, cDig: 40, dADig: 20, fADig: 10, hADig: 5, dBDig: 21, fBDig: 11, hBDig: 6, jTotal: 30, jDig: 4, hATotal: 12, junkDig: 1, trashDig: 1 };
  const all = [{ month: "2026-11-01", c: 100, dA: 50, fA: 30, hA: 12, dB: 51, fB: 31, hB: 13, j: 30 }];
  it("scope all + მონაცემი → ყველა წყარო; სხვა შემთხვევაში დიჯიტალი", () => {
    expect(trendChart([row], "A", "all", all)[0]).toMatchObject({ c: 100, d: 50, f: 30, h: 12, j: 30 });
    expect(trendChart([row], "B", "all", all)[0]).toMatchObject({ d: 51, f: 31, h: 13 });
    expect(trendChart([row], "A", "all", null)[0]).toMatchObject({ c: 40, d: 20, j: 4 });
    expect(trendChart([row], "A", "digital", all)[0]).toMatchObject({ c: 40, d: 20, j: 4 });
  });
});

describe("პროექტები: დიჯიტალი / არა-დიჯიტალი", () => {
  const deal = (id: number, p: Partial<Parameters<typeof makeDigitalDeal>[0]>) => makeDigitalDeal({ deal_id: id, in_c: true, ...p });
  const deals = [
    deal(1, { project_raw: "HISNI", class_source: "digital", class_info: "digital", in_j: true, in_h_a: true }),
    deal(2, { project_raw: "Hisni III", class_source: "non_digital", class_info: null, info_channel: null, in_j: true, in_h_a: true }),
    deal(3, { project_raw: "HISNI", class_source: "non_digital", class_info: "non_digital", in_h_a: true }),
    deal(4, { project_raw: "Sakeni", class_source: "digital", class_info: "digital", in_j: true }),
    deal(5, { project_raw: "ALL PROJECT", class_source: "digital", class_info: "digital" }),
    deal(6, { project_raw: null, class_source: "excluded", class_info: "unknown" }),
    deal(7, { project_raw: "HISNI, SAKENI", class_source: "digital", class_info: "digital" }),
  ];

  it("groups by normalized project, keeps All project apart from no project, generic rows last", () => {
    const rows = projectSplit(deals, "A", "c");
    expect(rows.map((r) => [r.project, r.total, r.generic])).toEqual([
      ["HISNI", 3, false], ["SAKENI", 1, false], [ALL_PROJECT_LABEL, 1, true], ["რამდენიმე პროექტი", 1, true], ["(არ არის მითითებული)", 1, true],
    ]);
    expect(rows[0].source).toEqual({ digital: 1, nonDigital: 2, other: 0 });
  });

  it("stage switch: J counts contracts, H follows the mode", () => {
    const j = projectSplit(deals, "A", "j");
    expect(j.map((r) => [r.project, r.total])).toEqual([["HISNI", 2], ["SAKENI", 1]]);
    expect(projectSplit(deals, "B", "h")).toEqual([]);
    expect(projectSplit(deals, "A", "h")[0].total).toBe(3);
  });

  it("share ignores unknown; insight picks top and bottom among real projects", () => {
    const rows = projectSplit(deals, "A", "j");
    expect(digitalShare(rows[0].source)).toBeCloseTo(0.5);
    expect(rows[0].info).toEqual({ digital: 1, nonDigital: 0, other: 1 });
    expect(digitalShare(rows[0].info)).toBe(1);
    const ins = splitInsight(rows, "source", 1);
    expect(ins.share).toBeCloseTo(2 / 3);
    expect(ins.top).toMatchObject({ project: "SAKENI", share: 1 });
    expect(ins.bottom).toMatchObject({ project: "HISNI", share: 0.5 });
    expect(splitInsight(rows, "source", 5).top).toBeNull();
  });
});
