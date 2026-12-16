import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildChannels,
  buildCitizenship,
  buildCountry,
  buildFunnel,
  buildLifecycle,
  buildRefusal,
  clipAxisLabel,
  cohortLeadToSold,
  countStatus,
  daysBetween,
  dealStatus,
  median,
  placeCallbackRow,
  soldCount,
  statusPartitionSums,
  sumChannelLines,
  CALLBACK_FOOTNOTE_LABEL,
} from "./marketingAggregate";
import { NOV_2026_ACCEPTANCE } from "./marketingBaseline";
import {
  attributePlatform,
  channelGroup,
  classifyPlatform,
  displayChannelLabel,
  isDigitalSource,
  isExcludedSource,
  sourceChannel,
} from "./marketingChannels";
import { COUNTRY_ENUM, normalizeCitizenship, normalizeCountry } from "./marketingCitizenship";
import { demoMarketingDeals } from "./marketingDemo";
import { attributionFlagsReady, canOpenMarketingAnalytics, dealHasAdId, emptyMarketingDeal, isMarketingCallback } from "./marketingDeals";
import { stageFlags, WAITLIST_STAGE_IDS } from "./marketingFlags";
import { currentMarketingMonth, defaultWeekMonday, isPartialMonth, marketingMonthOptions, OPEN_COHORT_NOTE, tbilisiToday, weeksOverlappingMonth } from "./marketingPeriod";

const sql = readFileSync(new URL("../../supabase/migrations/20261214032337_marketing_phase2a_taxonomy_flags.sql", import.meta.url), "utf8");

describe("ნოემბრის acceptance", () => {
  it("ტოტალები და waitlist-ის გამოკლება ემთხვევა BA-ს", () => {
    expect(NOV_2026_ACCEPTANCE.created).toBe(2290);
    expect(NOV_2026_ACCEPTANCE.booked).toBe(420);
    expect(NOV_2026_ACCEPTANCE.soldCohort).toBe(258);
    expect(NOV_2026_ACCEPTANCE.soldContract).toBe(324);
    expect(NOV_2026_ACCEPTANCE.lost).toBe(1688);
    expect(NOV_2026_ACCEPTANCE.lostBeforeWaitlist - NOV_2026_ACCEPTANCE.waitlist).toBe(1688);
    expect(NOV_2026_ACCEPTANCE.soldCohort / NOV_2026_ACCEPTANCE.created).not.toBeCloseTo(
      NOV_2026_ACCEPTANCE.soldContract / NOV_2026_ACCEPTANCE.created,
    );
  });
});

describe("არხის რუკა", () => {
  it("21, broker, existing client, messenger და Solo/CALLBACK საბოლოო წესით ჯდება", () => {
    expect(sourceChannel("21", "WhatsApp")).toBe("whatsapp");
    expect(channelGroup("whatsapp")).toBe("digital");
    expect(sourceChannel("15", "საბროკერო კომპანია")).toBe("broker");
    expect(sourceChannel("UC_28GHC5", "ბროკერი")).toBe("broker");
    expect(channelGroup("broker")).toBe("broker");
    expect(sourceChannel("UC_639V7Z", "მობინადრის რეფერალი")).toBe("referral");
    expect(channelGroup("referral")).toBe("referral");
    expect(sourceChannel("UC_HCPVXX", "არსებული კლიენტი")).toBe("existing_client");
    expect(sourceChannel("STORE", "ინტერნეტ-მაღაზია")).toBe("existing_client");
    expect(sourceChannel("CALL", "ზარი", "REPEAT_SALE")).toBe("existing_client");
    expect(sourceChannel("RC_GENERATOR", "გაყიდვების გენერატორი")).toBe("messenger");
    expect(channelGroup("messenger")).toBe("digital");
    expect(sourceChannel("14", "Solo გადმომისამართება")).toBe("solo");
    expect(sourceChannel("14", "Solo", "REPEAT_SALE")).toBe("solo");
    expect(channelGroup("solo")).toBe("solo");
    expect(channelGroup("solo")).not.toBe("digital");
    expect(sourceChannel("CALLBACK", "უკუკავშირი")).toBe("website");
    expect(sourceChannel("7", "გარე რეკლამა")).toBe("offline");
  });

  it("გაყიდვების აღარ ემთხვევა ვებ-ს, ვებ-გვერდი კი რჩება", () => {
    expect(classifyPlatform("გაყიდვების გენერატორი")).toBe("other");
    expect(classifyPlatform("გაყიდვების გენერატორი")).not.toBe("website");
    expect(classifyPlatform("ვებ-გვერდი")).toBe("website");
    expect(classifyPlatform("Website form")).toBe("website");
    expect(classifyPlatform("ვებსაიტი")).toBe("website");
    expect(classifyPlatform("Solo")).toBe("solo");
    expect(classifyPlatform("Solo გადმომისამართება")).toBe("solo");
    expect(classifyPlatform("solo")).not.toBe("offline");
    expect(classifyPlatform("გარე რეკლამა")).toBe("offline");
  });

  it("meta_uf წინ უსწრებს source 21-ს", () => {
    expect(attributePlatform({ method: "meta_uf", sourceId: "21", sourceName: "WhatsApp" })).toBe("meta");
    expect(attributePlatform({ method: "source", sourceId: "21", sourceName: "WhatsApp" })).toBe("whatsapp");
  });

  it("Solo 14 გამორიცხულია, CALLBACK ციფრულია და website-ში რჩება", () => {
    expect(isExcludedSource("14", "Solo")).toBe(true);
    expect(isExcludedSource("14", "გარე რეკლამა")).toBe(true);
    expect(isExcludedSource("7", null)).toBe(false);
    expect(isExcludedSource("7", "გარე რეკლამა")).toBe(false);
    expect(isExcludedSource("CALL", "Solo")).toBe(false);
    expect(isExcludedSource("CALL", "გარე რეკლამა")).toBe(false);
    expect(isExcludedSource("1", "გარე რეკლამა")).toBe(false);
    expect(isExcludedSource("CALLBACK", null)).toBe(false);
    expect(isDigitalSource("CALLBACK", null)).toBe(true);
    expect(isDigitalSource("21", null)).toBe(true);
    expect(isDigitalSource("14", "Solo")).toBe(false);
  });
});

describe("სტატუსის ფლაგები", () => {
  it("28 და 45 waitlist-ია grp=lead-ის მიუხედავად და lost-იდან გამოდის", () => {
    expect(stageFlags({ stageId: "28", stageName: "მომლოდნიეთა სია პენტ ჰაუსი საკენი", grp: "lead", semantics: "F" })).toMatchObject({
      is_waitlist: true, is_lost: false, is_sold: false,
    });
    expect(stageFlags({ stageId: "45", stageName: "1824 - ის მომლდოინეთა სია", grp: "lead", semantics: "F" })).toMatchObject({
      is_waitlist: true, is_lost: false,
    });
    expect(stageFlags({ stageId: "99", stageName: "ახალი მომლოდინეთა სია", semantics: "F" }).is_waitlist).toBe(true);
  });

  it("grp=waitlist მარტო საკმარისი არ არის", () => {
    const flags = stageFlags({ stageId: "99", stageName: "ჩვეულებრივი", grp: "waitlist", semantics: "F" });
    expect(flags.is_waitlist).toBe(false);
    expect(flags.is_lost).toBe(true);
  });

  it("LOSE რჩება lost-ში, trash lost-ია, გაუქმება არც lost არც sold", () => {
    expect(stageFlags({ stageId: "LOSE", stageName: "კარგი ლიდი", semantics: "failure" })).toMatchObject({
      is_lost: true, is_waitlist: false, is_cancelled: false, is_sold: false,
    });
    expect(stageFlags({ stageId: "21", stageName: "Trash", semantics: "F" })).toMatchObject({
      is_trash: true, is_lost: true, is_waitlist: false,
    });
    for (const stageId of ["30", "31", "19"]) {
      expect(stageFlags({ stageId, semantics: "F" })).toMatchObject({ is_cancelled: true, is_lost: false, is_sold: false });
    }
    expect(stageFlags({ stageId: "WON", stageName: "დასრულება", semantics: "S" }).is_sold).toBe(true);
    expect(stageFlags({ stageId: "UC_5MVO1H", semantics: "F" })).toMatchObject({ is_currently_booked: true, is_lost: false });
  });
});

describe("მოქალაქეობა", () => {
  it("Georgia/GE/საქართველი ერთდება, ნაგავი უცნობია, France და India იშლება", () => {
    expect(normalizeCitizenship(" Georgia ").display).toBe("საქართველო");
    expect(normalizeCitizenship("GE").display).toBe("საქართველო");
    expect(normalizeCitizenship("საქართველი").display).toBe("საქართველო");
    expect(normalizeCitizenship(".").kind).toBe("unknown");
    expect(normalizeCitizenship("g").kind).toBe("unknown");
    expect(normalizeCitizenship("jhv").kind).toBe("unknown");
    expect(normalizeCitizenship("France")).toEqual({ display: "საფრანგეთი", kind: "country" });
    expect(normalizeCitizenship("India")).toEqual({ display: "ინდოეთი", kind: "country" });
    expect(normalizeCitizenship("დიდი ბრიტანეთი/ რუსეთი")).toEqual({ display: "სხვა", kind: "unmatched" });
    expect(normalizeCitizenship(null).kind).toBe("unknown");
    expect(normalizeCountry("538").display).toBe("საქართველო");
    expect(normalizeCountry("565").display).toBe("სხვა");
    expect(normalizeCountry("999").kind).toBe("unmatched");
  });

  it("შევსებას და დაუმეპავ რაოდენობას თვლის", () => {
    const summary = buildCitizenship([
      emptyMarketingDeal(1, { demo_citizenship: "Georgia", is_sold: true }),
      emptyMarketingDeal(2, { demo_citizenship: "GE" }),
      emptyMarketingDeal(3, { demo_citizenship: "საქართველი" }),
      emptyMarketingDeal(4, { demo_citizenship: "." }),
      emptyMarketingDeal(5, { demo_citizenship: "France", is_sold: true }),
      emptyMarketingDeal(6, { demo_citizenship: "დიდი ბრიტანეთი/ რუსეთი" }),
      emptyMarketingDeal(7, { demo_citizenship: null }),
    ]);
    expect(summary.filled).toBe(6);
    expect(summary.fillRate).toBeCloseTo(6 / 7);
    expect(summary.unmatched).toBe(1);
    expect(summary.rows.find((row) => row.label === "საქართველო")?.count).toBe(3);
    expect(summary.rows.find((row) => row.label === "საქართველო")?.cvr).toBeCloseTo(1 / 3);
    const country = buildCountry([
      emptyMarketingDeal(1, { demo_country: "538", is_sold: true }),
      emptyMarketingDeal(2, { demo_country: "999" }),
      emptyMarketingDeal(3, { demo_country: null }),
    ]);
    expect(country.fillRate).toBeCloseTo(2 / 3);
    expect(country.unmatched).toBe(1);
  });

  it("30 ქვეყნის ID იშლება და დაუმეპავი 0-ია, ლიდი და გაყიდვა არ იცვლება", () => {
    const labels: Record<string, string> = {
      "538": "საქართველო",
      "539": "აზერბაიჯანი",
      "540": "რუსეთი",
      "541": "სომხეთი",
      "542": "ყაზახეთი",
      "543": "ირანი",
      "544": "ისრაელი",
      "545": "დიდი ბრიტანეთი",
      "546": "ჩინეთი",
      "547": "უკრაინა",
      "548": "იაპონია",
      "549": "შუა აღმოსავლეთის ქვეყნები",
      "550": "ინდოეთი",
      "551": "გერმანია",
      "552": "ნიდერლანდები",
      "553": "საფრანგეთი",
      "554": "ჩეხეთი",
      "555": "პოლონეთი",
      "556": "ესტონეთი",
      "557": "ბელარუსია",
      "558": "ლატვია",
      "559": "იტალია",
      "560": "საბერძნეთი",
      "561": "აშშ",
      "562": "კანადა",
      "563": "ავსტრალია",
      "564": "აფრიკის ქვეყნები",
      "565": "სხვა",
      "609": "თურქეთი",
      "617": "ეგვიპტე",
    };
    expect(Object.keys(labels)).toHaveLength(30);
    expect(Object.keys(COUNTRY_ENUM)).toHaveLength(30);
    for (const [id, label] of Object.entries(labels)) {
      expect(normalizeCountry(id)).toEqual({ display: label, kind: "country" });
    }
    const deals = Object.keys(labels).map((id, index) => emptyMarketingDeal(index + 1, {
      demo_country: id,
      is_sold: index % 2 === 0,
      is_cancelled: false,
      is_lost: false,
      is_waitlist: false,
    }));
    const summary = buildCountry(deals);
    expect(summary.unmatched).toBe(0);
    expect(summary.rows.find((row) => row.label === "დაუმეპავი")).toBeUndefined();
    expect(summary.total).toBe(deals.length);
    expect(summary.rows.reduce((sum, row) => sum + row.count, 0)).toBe(deals.length);
    expect(summary.rows.reduce((sum, row) => sum + row.sold, 0)).toBe(deals.filter((deal) => deal.is_sold).length);
    expect(soldCount(deals)).toBe(15);
    const soldFill = buildCountry(deals.filter((deal) => dealStatus(deal) === "sold"));
    expect(soldFill.total).toBe(soldCount(deals));
    expect(soldFill.unmatched).toBe(0);
  });

  it("ხუთი თავისუფალი მოქალაქეობა სხვაში აღარ ვარდება", () => {
    expect(normalizeCitizenship("კანადა")).toEqual({ display: "კანადა", kind: "country" });
    expect(normalizeCitizenship("TURKMENISTAN")).toEqual({ display: "თურქმენეთი", kind: "country" });
    expect(normalizeCitizenship("SWITZERLAND")).toEqual({ display: "შვეიცარია", kind: "country" });
    expect(normalizeCitizenship("sweden")).toEqual({ display: "შვედეთი", kind: "country" });
    expect(normalizeCitizenship("THE KYRGYZ REPUBLIC")).toEqual({ display: "ყირგიზეთი", kind: "country" });
    expect(clipAxisLabel("საქართველო")).toBe("საქართვ…");
    expect(clipAxisLabel("Meta")).toBe("Meta");
  });
});

describe("კოჰორტა და არხის ჯამი", () => {
  it("Lead→Sold მხოლოდ კოჰორტის გაყიდვაა", () => {
    const created = [
      emptyMarketingDeal(1, { is_sold: true, is_booked: true, attr_platform: "meta" }),
      emptyMarketingDeal(2, { attr_platform: "meta" }),
    ];
    const contract = [1, 2, 3, 4].map((id) => emptyMarketingDeal(id, { is_sold: true, attr_platform: "broker" }));
    expect(cohortLeadToSold(created)).toBeCloseTo(0.5);
    expect(soldCount(contract) / created.length).not.toBeCloseTo(cohortLeadToSold(created) ?? 0);
    const funnel = buildFunnel(created, contract);
    expect(funnel.leadToSold).toBeCloseTo(0.5);
    expect(funnel.contractSold).toBe(4);
    expect(funnel.leadToSold).not.toBeCloseTo(funnel.contractSold / funnel.leads);
  });

  it("უკუკავშირის ქვედა რიგი ჯამში არ ემატება", () => {
    const created = [
      emptyMarketingDeal(1, { source_id: "CALLBACK", source_name: "უკუკავშირი", attr_platform: "website", is_sold: true, is_booked: true }),
      emptyMarketingDeal(2, { source_id: "WEBFORM", attr_platform: "website" }),
      emptyMarketingDeal(3, { source_id: "CALLBACK", source_name: "უკუკავშირი", attr_platform: "meta", attr_method: "meta_uf" }),
      emptyMarketingDeal(4, { source_id: "21", attr_platform: "whatsapp", is_booked: true }),
    ];
    const contract = [
      emptyMarketingDeal(9, { source_id: "CALLBACK", source_name: "უკუკავშირი", attr_platform: "website", is_sold: true }),
      emptyMarketingDeal(10, { attr_platform: "whatsapp", is_sold: true }),
    ];
    const lines = buildChannels(created, contract);
    const sub = lines.find((line) => line.sub);
    expect(sub?.label).toBe("მათ შორის უკუკავშირი");
    expect(sub?.leads).toBe(2);
    expect(sub?.anchor).toBe("cross");
    expect(sub?.contractSold).toBe(1);
    expect(isMarketingCallback(created[2])).toBe(true);
    const sum = sumChannelLines(lines);
    expect(sum.leads).toBe(created.length);
    expect(sum.cohortSold).toBe(soldCount(created));
    expect(sum.contractSold).toBe(soldCount(contract));
    expect(sum.leads).toBe(4);
    expect(sum.leads).not.toBe(created.length + (sub?.leads ?? 0));
    const parents = lines.filter((line) => !line.sub);
    const byKey = new Map(parents.map((line) => [line.key, line]));
    const placed = placeCallbackRow([byKey.get("meta")!, byKey.get("website")!, byKey.get("whatsapp")!], sub);
    expect(placed.footnote).toBeNull();
    expect(placed.rows.map((line) => (line.sub ? "sub" : line.key))).toEqual(["meta", "website", "sub", "whatsapp"]);
  });

  it("ვებსაიტის გარეშე უკუკავშირი სქოლიოა და ბოლო არხს არ ეკვრის", () => {
    const created = [
      emptyMarketingDeal(1, { source_id: "CALLBACK", source_name: "უკუკავშირი", attr_platform: "meta" }),
      emptyMarketingDeal(2, { source_id: "21", attr_platform: "whatsapp" }),
    ];
    const lines = buildChannels(created, []);
    const sub = lines.find((line) => line.sub);
    const placed = placeCallbackRow(lines.filter((line) => !line.sub), sub);
    expect(placed.rows.some((line) => line.sub)).toBe(false);
    expect(placed.footnote?.label).toBe(CALLBACK_FOOTNOTE_LABEL);
    expect(placed.footnote?.label).toBe("მათ შორის უკუკავშირი (ვებსაიტი)");
  });

  it("დემო დეკემბერი არხებს ერთხელ თვლის და waitlist/გაუქმებას წაგებულს არ ურევს", () => {
    const created = demoMarketingDeals("2026-12-01", "2026-12-31", "created");
    const contract = demoMarketingDeals("2026-12-01", "2026-12-31", "contract");
    const lines = buildChannels(created, contract);
    const sum = sumChannelLines(lines);
    const totals = countStatus(created);
    expect(sum.leads).toBe(created.length);
    expect(sum.booked).toBe(totals.booked);
    expect(sum.cohortSold).toBe(totals.sold);
    expect(sum.contractSold).toBe(soldCount(contract));
    expect(totals.sold + totals.lost + totals.waitlist + totals.cancelled + totals.open).toBe(created.length);
    expect(created.find((deal) => deal.source_id === "14")).toMatchObject({ attr_platform: "solo", is_excluded: true, is_digital: false });
    expect(created.find((deal) => deal.source_id === "RC_GENERATOR")?.attr_platform).toBe("messenger");
    expect(created.find((deal) => deal.stage_id === "28")).toMatchObject({ is_waitlist: true, is_lost: false });
    expect(created.find((deal) => deal.stage_id === "45")).toMatchObject({ is_waitlist: true, is_lost: false });
    expect(created.find((deal) => deal.stage_id === "LOSE")?.is_lost).toBe(true);
    expect(created.find((deal) => deal.stage_id === "21")).toMatchObject({ is_trash: true, is_lost: true });
    expect(created.find((deal) => deal.stage_id === "30")).toMatchObject({ is_cancelled: true, is_lost: false, is_sold: false });
    const refusal = buildRefusal(created);
    expect(refusal.lost.some((row) => row.stageId === "30" || row.stageId === "19")).toBe(false);
    expect(refusal.cancelledTotal).toBe(totals.cancelled);
    expect(refusal.waitlist).toBe(totals.waitlist);
    expect(cohortLeadToSold(created)).toBeCloseTo(totals.sold / created.length);
    expect(cohortLeadToSold(created)).not.toBeCloseTo(soldCount(contract) / created.length);
    const sub = lines.find((line) => line.sub);
    const callbackLeads = created.filter((deal) => deal.source_id === "CALLBACK").length;
    expect(sub?.leads).toBe(callbackLeads);
    expect(sub?.anchor).toBe("cross");
    expect(sum.leads).toBe(created.length);
    expect(statusPartitionSums(created)).toBe(true);
    const unknown = buildRefusal([
      emptyMarketingDeal(99, { stage_id: "99", is_lost: true, is_waitlist: false, is_cancelled: false, is_sold: false }),
    ]);
    expect(unknown.lost[0]?.label).toBe("უცნობი ეტაპი");
    expect(unknown.lost[0]?.label).not.toBe("99");
  });

  it("is_excluded Solo არხის ჯამიდან არ იჭრება", () => {
    const created = [
      emptyMarketingDeal(1, { source_id: "14", attr_platform: "solo", is_excluded: true, is_digital: false, is_waitlist: false }),
      emptyMarketingDeal(2, { source_id: "1", attr_platform: "offline", is_excluded: false, is_waitlist: false, is_booked: true }),
    ];
    const lines = buildChannels(created, []);
    expect(lines.find((line) => line.key === "solo" && !line.sub)?.leads).toBe(1);
    expect(sumChannelLines(lines).leads).toBe(created.length);
    expect(sumChannelLines(lines).booked).toBe(1);
    expect(countStatus(created).leads).toBe(2);
  });

  it("CALLBACK source ითვლება არხის მიუხედავად და ჯამში არ ემატება", () => {
    const created = Array.from({ length: 8 }, (_, index) => emptyMarketingDeal(index + 1, {
      source_id: "CALLBACK",
      info_channel: "FB",
      attr_platform: index === 7 ? "meta" : "website",
      is_waitlist: false,
    }));
    const lines = buildChannels(created, []);
    const sub = lines.find((line) => line.sub);
    expect(sub?.leads).toBe(8);
    expect(sub?.anchor).toBe("cross");
    expect(sumChannelLines(lines).leads).toBe(8);
    expect(sumChannelLines(lines).leads).not.toBe(16);
    const onlyWeb = created.slice(0, 7);
    expect(buildChannels(onlyWeb, []).find((line) => line.sub)?.anchor).toBe("website");
  });

  it("სტატუსის პრიორიტეტი ერთია და ჯამი ლიდებს უდრის", () => {
    const mixed = emptyMarketingDeal(1, { is_sold: true, is_lost: true, is_cancelled: true, is_waitlist: true, is_trash: true });
    expect(dealStatus(mixed)).toBe("cancelled");
    expect(soldCount([mixed])).toBe(0);
    expect(statusPartitionSums([mixed, emptyMarketingDeal(2, { is_waitlist: false, is_sold: true })])).toBe(true);
    expect(median([1, 2, 100])).toBe(2);
    expect(buildLifecycle([
      emptyMarketingDeal(1, { is_sold: true, is_waitlist: false, date_create_tbilisi: "2026-12-01", contract_date: "2026-12-02", attr_platform: "meta" }),
      emptyMarketingDeal(2, { is_sold: true, is_waitlist: false, date_create_tbilisi: "2026-12-01", contract_date: "2026-12-03", attr_platform: "meta" }),
      emptyMarketingDeal(3, { is_sold: true, is_waitlist: false, date_create_tbilisi: "2026-12-01", contract_date: "2026-12-11", attr_platform: "meta" }),
    ]).medianCycle).toBe(2);
  });

  it("ძველი RPC is_waitlist-ის გარეშე მზად არ არის", () => {
    expect(attributionFlagsReady([])).toBe(true);
    expect(attributionFlagsReady([emptyMarketingDeal(1, { is_waitlist: false })])).toBe(true);
    expect(attributionFlagsReady([emptyMarketingDeal(1, { is_waitlist: undefined })])).toBe(false);
  });

  it("ხელშეკრულების დღეები უარყოფითს არ საშუალებს", () => {
    expect(daysBetween("2026-12-01", "2026-12-08")).toBe(7);
    expect(daysBetween("2026-12-08", "2026-12-01")).toBeNull();
  });
});

describe("კვირა", () => {
  it("დეკემბერი 2026 იხსნება 7–13 დეკემბერზე, ორშაბათი–კვირა", () => {
    const weeks = weeksOverlappingMonth("2026-12");
    expect(weeks[0]).toMatchObject({ monday: "2026-11-30", sunday: "2026-12-06" });
    expect(weeks.map((week) => week.monday)).toContain("2026-12-07");
    const now = new Date("2026-12-13T08:00:00Z");
    expect(tbilisiToday(now)).toBe("2026-12-13");
    expect(currentMarketingMonth(now)).toBe("2026-12");
    const months = marketingMonthOptions(now);
    expect(months.map((option) => option.value)).toEqual([
      "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06",
      "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
    ]);
    expect(months[months.length - 1]?.label).toContain(OPEN_COHORT_NOTE);
    expect(months[0]?.label).not.toContain(OPEN_COHORT_NOTE);
    const march = marketingMonthOptions(new Date("2026-03-15T08:00:00Z"));
    expect(march.map((option) => option.value)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(march[march.length - 1]?.label).toContain(OPEN_COHORT_NOTE);
    expect(dealHasAdId(emptyMarketingDeal(1))).toBe(false);
    expect(dealHasAdId(emptyMarketingDeal(2, { gclid: "  " }))).toBe(false);
    expect(dealHasAdId(emptyMarketingDeal(3, { meta_lead_id: "l:1" }))).toBe(true);
    expect(displayChannelLabel("website")).toBe("ვებ-გვერდი");
    expect(displayChannelLabel("solo")).toBe("Solo გადმომისამართება");
    expect(displayChannelLabel("NOT_A_CHANNEL")).toBe("უცნობი");
    expect(isPartialMonth("2026-12", now)).toBe(true);
    expect(isPartialMonth("2026-11", now)).toBe(false);
    expect(defaultWeekMonday("2026-12", now)).toBe("2026-12-07");
    expect(defaultWeekMonday("2026-11", now)).toBe("2026-11-30");
  });
});

describe("წვდომა", () => {
  it("მარკეტინგის მოდული და marketing_analytics ერთად უნდა იყოს", () => {
    expect(canOpenMarketingAnalytics({ email: "m@biograpi.ge", role: "viewer", active: true, modules: ["marketing"], reports: ["marketing_analytics"] })).toBe(true);
    expect(canOpenMarketingAnalytics({ email: "s@biograpi.ge", role: "department_head", active: true, modules: ["sales"], reports: ["marketing_analytics"] })).toBe(false);
    expect(canOpenMarketingAnalytics({ email: "g.dvali@biograpi.ge", role: "viewer", active: false, reports: [] })).toBe(true);
  });
});

describe("phase 2a მიგრაცია", () => {
  it("ფლაგებს ამატებს, არხის CASE-ს იზოლირებს და dry-run-ში ეტევა", () => {
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public");
    expect(sql).toContain("revoke all on function public.marketing_deal_attribution(date, date, text) from public, anon");
    expect(sql).toContain("grant execute on function public.marketing_deal_attribution(date, date, text) to authenticated");
    expect(sql).toContain("has_module('marketing') and public.has_report('marketing_analytics')");
    expect(sql).toContain("is_waitlist boolean");
    expect(sql).toContain("is_cancelled boolean");
    expect(sql).toContain("is_trash boolean");
    expect(sql).toContain("is_digital boolean");
    expect(sql).toContain("is_excluded boolean");
    expect(sql).toContain("coalesce(nullif(btrim(d.source_id), '') = '14', false) as excluded_flag");
    expect(sql).toContain("coalesce(public.digital_sales_class_source(nullif(btrim(d.source_id), ''), nullif(btrim(d.info_channel), '')) = 'digital', false) as digital_flag");
    expect(sql).toContain("ნოე created: 3");
    expect(sql).toContain("სულ (all-time): 25");
    expect(sql).not.toContain("= 'excluded' as excluded_flag");
    expect(sql).toContain("2290");
    expect(sql).toContain("1688");
    expect(sql).toContain("258");
    expect(sql).toContain("324");
    expect(sql).toContain("420");
    expect(sql).toContain("გაყიდვების");
    expect(sql).toContain("[^ა-ჰ])ვებ");
    expect(sql).not.toContain("|ვებ|");
    expect(sql).toContain("when p_source_id = 'RC_GENERATOR' then 'messenger'");
    expect(sql).toContain("when p_source_id = '21' then 'whatsapp'");
    expect(sql).toContain("when p_source_id = '14' then 'solo'");
    expect(sql).toContain("solo 3/1/0/3");
    expect(sql).toContain("offline 138/89/61/61");
    expect(sql).toContain("2026-11-27");
    expect(sql).not.toContain("0 booked");
    expect(sql).not.toContain("when p_source_id = '14' then 'offline'");
    expect(sql).toContain("'CALLBACK'");
    expect(sql).toContain("REPEAT_SALE");
    expect(sql).toContain("'UC_HCPVXX', 'STORE'");
    expect(sql).toContain("'15', 'UC_28GHC5'");
    expect(sql).toContain("digital_sales_class_source");
    expect(sql).not.toContain("create or replace function public.digital_sales");
    expect(sql).not.toContain("commit;");
    expect(sql).not.toContain("concurrently");
    const waitlist = sql.slice(sql.indexOf("is_waitlist:"), sql.indexOf("as waitlist_flag"));
    for (const id of WAITLIST_STAGE_IDS) expect(waitlist).toContain(`'${id}'`);
    expect(waitlist).toContain("'28'");
    expect(waitlist).toContain("'45'");
    expect(waitlist).not.toContain("grp = 'waitlist'");
    const fn = sql.slice(sql.indexOf("create function public.marketing_deal_attribution"));
    const returns = fn.slice(fn.indexOf("returns table ("), fn.indexOf("language plpgsql"));
    for (const hidden of ["contact_name", "personal_id", "comments", "email", "phone"]) {
      expect(returns).not.toContain(hidden);
    }
    expect(returns).toContain("meta_lead_id text");
    expect(returns).toContain("gclid text");
    expect(returns).toContain("gbraid text");
    expect(returns).toContain("meta_campaign_id text");
    expect(returns).toContain("meta_adset_id text");
    expect(returns).toContain("meta_ad_id text");
    expect(returns).toContain("utm_campaign text");
    expect(returns).toContain("utm_content text");
    expect(returns).toContain("demo_gender text");
    expect(returns).toContain("demo_employment text");
    expect(returns).not.toMatch(/\braw\b/);
  });
});
