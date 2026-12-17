import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { excelWorkbookXml, toCsv } from "./format";
import { demoSalesData } from "./demo";
import {
  EMPTY_CHANNEL_LABEL,
  INFO_CHANNEL_CODE,
  displayChannelLabel,
  isEnumerationField,
  resolveEnumLabel,
} from "./domain";
import { channelFilterOptions, enrich, funnel, groupBy } from "./metrics";
import { salesReportSheet } from "./reports";
import { makeCalendar } from "./worktime";
import { SalesData, Stage } from "./types";

const ITEMS = [
  { ID: "424", VALUE: "FB" },
  { ID: "2057", VALUE: "ვებ-გამომწერი" },
  { ID: "432", VALUE: "ვებ-გვერდი" },
  { ID: "1519", VALUE: "Website Chat Respond.io" },
  { ID: "984", VALUE: "საბროკერო გადმომისამართება" },
];

describe("UF_CRM_1684838976302 → info_channel ლეიბლი", () => {
  it("კოდი channel-ის ველია და ცნობილი ID ლეიბლად იშლება", () => {
    expect(INFO_CHANNEL_CODE).toBe("UF_CRM_1684838976302");
    expect(resolveEnumLabel("424", ITEMS)).toBe("FB");
    expect(resolveEnumLabel(2057, ITEMS)).toBe("ვებ-გამომწერი");
    expect(resolveEnumLabel("432", ITEMS)).toBe("ვებ-გვერდი");
    expect(resolveEnumLabel("1519", ITEMS)).toBe("Website Chat Respond.io");
    expect(resolveEnumLabel(" 984 ", ITEMS)).toBe("საბროკერო გადმომისამართება");
  });

  it("ცარიელი null-ია, უცნობი ID რჩება, უკვე ლეიბლი არ იცვლება", () => {
    expect(resolveEnumLabel(null, ITEMS)).toBeNull();
    expect(resolveEnumLabel(undefined, ITEMS)).toBeNull();
    expect(resolveEnumLabel("", ITEMS)).toBeNull();
    expect(resolveEnumLabel("   ", ITEMS)).toBeNull();
    expect(resolveEnumLabel([], ITEMS)).toBeNull();
    expect(resolveEnumLabel("7777", ITEMS)).toBe("7777");
    expect(resolveEnumLabel("  7777  ", ITEMS)).toBe("7777");
    expect(resolveEnumLabel("FB", ITEMS)).toBe("FB");
    expect(resolveEnumLabel("  ვებ-გამომწერი  ", ITEMS)).toBe("ვებ-გამომწერი");
    expect(resolveEnumLabel("Website Chat Respond.io", ITEMS)).toBe("Website Chat Respond.io");
    expect(resolveEnumLabel("ვებ-გვერდი", null)).toBe("ვებ-გვერდი");
  });

  it("მასივი, JSON-სტრიქონი და ობიექტური items იშლება და არ ცვივა", () => {
    expect(resolveEnumLabel(["424", "984"], ITEMS)).toBe("FB, საბროკერო გადმომისამართება");
    expect(resolveEnumLabel(["2057", "7777", ""], ITEMS)).toBe("ვებ-გამომწერი, 7777");
    expect(resolveEnumLabel('["1519","432"]', ITEMS)).toBe("Website Chat Respond.io, ვებ-გვერდი");
    expect(resolveEnumLabel("[არა json", ITEMS)).toBe("[არა json");
    expect(resolveEnumLabel({ ID: "424" }, ITEMS)).toBe("FB");
    expect(resolveEnumLabel("432", { "424": "FB", "432": { VALUE: "ვებ-გვერდი" } })).toBe("ვებ-გვერდი");
    expect(resolveEnumLabel("424", { "424": "FB" })).toBe("FB");
  });

  it("enumeration ველი items-ითაც იცნობა, ჩვეულებრივი ტექსტი კი არა", () => {
    expect(isEnumerationField({ type: "enumeration", items: null })).toBe(true);
    expect(isEnumerationField({ type: "string", items: ITEMS })).toBe(true);
    expect(isEnumerationField({ type: "string", items: { "424": "FB" } })).toBe(true);
    expect(isEnumerationField({ type: "money", items: null })).toBe(false);
    expect(isEnumerationField(null)).toBe(false);
  });
});

const st = (id: string, grp: Stage["grp"], sort: number): Stage => ({ id, name: id, grp, sort, category_id: 0, semantics: "P", color: null, grp_locked: false });
const t = (s: string) => new Date(s + "+04:00").toISOString();
const base: SalesData = {
  stages: [st("NEW", "lead", 1), st("BOOK", "booked", 3), st("WON", "contracted", 4)],
  deals: [], history: [], products: [], tasks: [], holidays: [], fieldMap: [],
  settings: { work_schedule: { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 }, cycle_start_group: "active", sync: { categories: [0], since: "2026-01-01" }, source_groups: {}, project_aliases: {}, bitrix_portal_url: "" },
};
const deal = (id: number, info: string | null, channel: string | null, stage = "NEW"): any => ({
  id, stage_id: stage, date_create: t("2026-12-07T12:00:00"), date_modify: t("2026-12-07T12:00:00"),
  project_raw: "HISNI", source_name: "ზარი", info_channel: info, channel,
});

describe("ფანელის დაჯგუფება და CSV", () => {
  it("ლეიბლით ჯგუფდება, ცარიელი ერთ ვარიანტად იკეცება და ჯამი არ ირღვევა", () => {
    const data = {
      ...base,
      deals: [
        deal(1, "FB", "FB"),
        deal(2, "ვებ-გვერდი", null),
        deal(3, null, null),
        deal(4, "   ", "  "),
        deal(5, "9999", "9999"),
        deal(6, null, "Website Chat Respond.io", "WON"),
      ],
      history: [
        { id: 1, deal_id: 6, stage_id: "NEW", type_id: 1, created_time: t("2026-12-07T12:00:00") },
        { id: 2, deal_id: 6, stage_id: "WON", type_id: 2, created_time: t("2026-12-08T12:00:00") },
      ],
    };
    const all = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
    expect(all.map((row) => row.channelLabel)).toEqual([
      "FB",
      "ვებ-გვერდი",
      EMPTY_CHANNEL_LABEL,
      EMPTY_CHANNEL_LABEL,
      "9999",
      "Website Chat Respond.io",
    ]);
    expect(displayChannelLabel("  ", null)).toBe(EMPTY_CHANNEL_LABEL);
    expect(displayChannelLabel(null, " FB ")).toBe("FB");

    const grouped = groupBy(all, (row) => row.channelLabel);
    const leads = [...grouped.values()].reduce((sum, rows) => sum + funnel(rows).leads, 0);
    expect(leads).toBe(all.length);
    expect(grouped.get(EMPTY_CHANNEL_LABEL)).toHaveLength(2);
    expect(grouped.get("9999")).toHaveLength(1);
    expect(funnel(grouped.get("Website Chat Respond.io")!)).toMatchObject({ leads: 1, contracted: 1 });

    const csv = toCsv([
      ["რა არხით გაიგო", "ლიდები", "კონტრაქტი"],
      ...[...grouped.entries()].map(([key, rows]) => {
        const counts = funnel(rows);
        return [key, counts.leads, counts.contracted];
      }),
      ["სულ", all.length, funnel(all).contracted],
    ]);
    expect(csv).toContain("FB");
    expect(csv).toContain("ვებ-გვერდი");
    expect(csv).toContain("Website Chat Respond.io");
    expect(csv).toContain(EMPTY_CHANNEL_LABEL);
    expect(csv).toContain("9999");
    expect(csv).not.toContain("2057");
    expect(csv).not.toContain("424");
  });
});

const SCREEN_IDS = ["984", "610", "525", "524"] as const;

describe("#/sales/deals არხის სვეტი, ფილტრი და CSV", () => {
  const data = {
    ...base,
    deals: [
      deal(1, "984", "საბროკერო გადმომისამართება", "WON"),
      deal(2, "610", "Insta"),
      deal(3, "525", "FB"),
      deal(4, "524", "ვებ-გვერდი"),
      deal(5, null, null),
      deal(6, "   ", "  "),
      deal(7, "9999", "9999"),
      deal(8, "FB", "610"),
    ],
  };
  const all = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
  const salesTab = all.filter((row) => row.stage_id === "WON");
  const createdTab = all;
  const forbidden = (text: string) => {
    for (const id of SCREEN_IDS) expect(text).not.toContain(id);
  };

  it("გაყიდვები და ახალი გარიგებები ID-ს კი არა, ლეიბლს აჩვენებს", () => {
    expect(salesTab.map((row) => row.channelLabel)).toEqual(["საბროკერო გადმომისამართება"]);
    expect(createdTab.map((row) => row.channelLabel)).toEqual([
      "საბროკერო გადმომისამართება",
      "Insta",
      "FB",
      "ვებ-გვერდი",
      EMPTY_CHANNEL_LABEL,
      EMPTY_CHANNEL_LABEL,
      "9999",
      "FB",
    ]);
    expect(displayChannelLabel("984", "საბროკერო გადმომისამართება")).toBe("საბროკერო გადმომისამართება");
    expect(displayChannelLabel("FB", "610")).toBe("FB");
    expect(displayChannelLabel("9999", null)).toBe("9999");
  });

  it("არხის ფილტრსა და ორივე ტაბის CSV-ში ეს ID-ები აღარ ჩანს", () => {
    const options = channelFilterOptions(createdTab);
    expect(options).toEqual([
      "FB",
      "Insta",
      EMPTY_CHANNEL_LABEL,
      "ვებ-გვერდი",
      "საბროკერო გადმომისამართება",
      "9999",
    ].sort((a, b) => a.localeCompare(b, "ka")));
    for (const id of SCREEN_IDS) expect(options).not.toContain(id);

    const csv = (rows: { channelLabel: string }[]) => toCsv([["არხი"], ...rows.map((row) => [row.channelLabel])]);
    forbidden(csv(salesTab));
    forbidden(csv(createdTab));
    expect(csv(salesTab)).toContain("საბროკერო გადმომისამართება");
    expect(csv(createdTab)).toContain(EMPTY_CHANNEL_LABEL);
    expect(csv(createdTab)).toContain("9999");
    expect(funnel(createdTab).leads).toBe(createdTab.length);
  });
});

describe("#/sales/report რა არხით გაიგო — ცხრილი, CSV და Excel", () => {
  const data = {
    ...base,
    deals: [
      { ...deal(11, "432", "ვებ-გვერდი", "WON"), contract_date: "2026-12-08", amount: 1000, floor: "3", apartment_no: "12" },
      { ...deal(12, "424", "FB", "WON"), contract_date: "2026-12-09", amount: 2000, floor: "4", apartment_no: "18" },
      { ...deal(13, null, "   ", "WON"), contract_date: "2026-12-10", amount: 0 },
    ],
  };
  const all = enrich(data, makeCalendar(), Date.parse(t("2026-12-20T12:00:00")));
  const sheet = salesReportSheet(all, () => "კლიენტი", () => "—", (row) => row.apt.total ?? 0);
  const column = sheet[0].indexOf("რა არხით გაიგო ინფორმაცია");
  const heard = sheet.slice(1, -1).map((row) => row[column]);

  it("ცხრილის სვეტი 432 და 424-ს ლეიბლად წერს", () => {
    expect(column).toBe(12);
    expect(all.map((row) => row.channelLabel)).toEqual(["ვებ-გვერდი", "FB", EMPTY_CHANNEL_LABEL]);
    expect(heard).toEqual(["ვებ-გვერდი", "FB", EMPTY_CHANNEL_LABEL]);
    expect(heard).not.toContain("432");
    expect(heard).not.toContain("424");
  });

  it("CSV და Excel იგივე ლეიბლებს იღებს", () => {
    const csv = toCsv(sheet);
    const excel = excelWorkbookXml(sheet, "Sales");
    for (const body of [csv, excel]) {
      expect(body).toContain("ვებ-გვერდი");
      expect(body).toContain("FB");
      expect(body).toContain(EMPTY_CHANNEL_LABEL);
      expect(body).not.toContain(">432<");
      expect(body).not.toContain(",432,");
      expect(body).not.toContain(",432\n");
      expect(body).not.toContain(">424<");
      expect(body).not.toContain(",424,");
      expect(body).not.toContain(",424\n");
    }
    expect(excel).toContain('<Data ss:Type="String">ვებ-გვერდი</Data>');
    expect(excel).toContain('<Data ss:Type="String">FB</Data>');
    expect(excel).toContain(`<Data ss:Type="String">${EMPTY_CHANNEL_LABEL}</Data>`);
  });
});

describe("რვა გაყიდვების ტაბი", () => {
  const read = (name: string) => readFileSync(new URL(`../pages/sales/${name}`, import.meta.url), "utf8");
  const sales = read("SalesPage.tsx");
  const deals = read("DealsTable.tsx");
  const funnelView = read("FunnelView.tsx");
  const reports = read("LivingReports.tsx");
  const pages = [
    read("Overview.tsx"),
    funnelView,
    read("Timing.tsx"),
    deals,
    reports,
    read("BookingSlaReport.tsx"),
    read("DealDrawer.tsx"),
    read("DefectiveContracts.tsx"),
  ];

  it("რვავე ტაბი ჩამოთვლილია და არხის ნედლ ველს არცერთი არ ხატავს", () => {
    for (const label of ["მიმოხილვა", "Sales Funnel", "ლიდის / ციკლის დრო", "გარიგებები", "გაყიდვების რეპორტი", "გაუქმებები", "ბინის ცვლილება", "ჯავშანი / SLA"]) {
      expect(sales).toContain(label);
    }
    expect(sales).toContain("channelFilterOptions(scoped)");
    expect(sales).toContain('Sel label="არხი"');
    expect(sales).toContain('t !== "booking"');
    expect(deals).toContain("გაყიდვები");
    expect(deals).toContain("ახალი გარიგებები");
    expect(deals).toContain('s("channelLabel", "არხი")');
    expect(deals).toContain("{d.channelLabel}");
    expect(deals).toContain("x.channelLabel");
    expect(funnelView).toContain('["channelLabel", "რა არხით გაიგო"]');
    expect(reports).toContain("salesReportSheet");
    expect(reports).toContain("rows={sheetRows}");
    expect(reports).toContain('downloadCsv(`${filename}.csv`, rows)');
    expect(reports).toContain('downloadExcel(`${filename}.xls`, rows, sheet)');
    expect(reports).toContain("{deal.channelLabel}");
    expect(reports).toContain("რა არხით გაიგო ინფორმაცია");
    for (const src of pages) {
      expect(src).not.toMatch(/\.info_channel\b/);
      expect(src).not.toMatch(/\.(channel)(?!Label)\b/);
    }
  });
});

describe("info_channel-ის წყაროები", () => {
  const sync = readFileSync(new URL("../../supabase/functions/bitrix-sync/index.ts", import.meta.url), "utf8");
  const sql = readFileSync(new URL("../../supabase/migrations/20261213000003_backfill_info_channel_labels.sql", import.meta.url), "utf8");
  const api = readFileSync(new URL("./api.ts", import.meta.url), "utf8");
  const funnel = readFileSync(new URL("../pages/sales/FunnelView.tsx", import.meta.url), "utf8");
  const report = readFileSync(new URL("../pages/sales/LivingReports.tsx", import.meta.url), "utf8");
  const demo = readFileSync(new URL("./demo.ts", import.meta.url), "utf8");

  it("bitrix-sync items-ს ინახავს და enumeration-ს ლეიბლად წერს", () => {
    expect(sync).toContain("resolveEnumLabel");
    expect(sync).toContain("isEnumerationField");
    expect(sync).toContain("items: f.items ?? null");
    expect(sync).toContain('code.startsWith("UF_")');
    expect(sync).toContain("info_channel: infoChannel");
  });

  it("მიგრაცია იდემპოტენტურია და სვეტს, ხედვას, grant-ს არ შლის", () => {
    expect(sql).toContain("UF_CRM_1684838976302");
    expect(sql).toContain("public.bx_fields");
    expect(sql).toContain("item->>'ID'");
    expect(sql).toContain("item->>'VALUE'");
    expect(sql).toContain("jsonb_typeof(p_items) = 'object'");
    expect(sql).toContain("new.info_channel := public.bx_enum_label(k_info, new.raw->>k_info)");
    expect(sql).toContain("d.info_channel is distinct from resolved.label");
    expect(sql).toContain("exception when others then");
    expect(sql).toContain("revoke all on function public.bx_enum_label(text, text) from public, anon;");
    expect(sql).not.toMatch(/drop\s+(table|view|column)/i);
    expect(sql).not.toMatch(/alter\s+table\s+public\.deals\s+drop/i);
    expect(sql).not.toContain("deals_safe");
    expect(sql).not.toMatch(/grant execute on function public\.bx_enum_label\([\s\S]*to anon/i);
  });

  it("გაყიდვების ქეში v7-ია, რომ ძველი რიცხვითი კოდი აღარ დაბრუნდეს", () => {
    expect(api).toContain("sales:v7:");
    expect(api).toContain('idbDeletePrefix("sales:v6:")');
    expect(api).not.toMatch(/return `sales:v6:/);
  });

  it("ფანელი და გაყიდვების რეპორტი channelLabel-ს ხატავს და აექსპორტებს", () => {
    expect(funnel).toContain('["channelLabel", "რა არხით გაიგო"]');
    expect(funnel).toContain("r.key");
    expect(report).toContain("deal.channelLabel");
    expect(report).not.toContain('deal.info_channel || deal.channel');
    expect(demo).toContain('info_channel: heard');
    expect(demo).not.toMatch(/info_channel:\s*"\d+"/);
  });

  it("დემო არხები ლეიბლებია და ცარიელი ერთ წარწერად ჩანს", () => {
    const data = demoSalesData(Date.parse("2026-12-01T12:00:00Z"));
    const labels = new Set<string>();
    let empty = 0;
    for (const row of data.deals) {
      const label = displayChannelLabel(row.info_channel, row.channel);
      expect(label).not.toMatch(/^\d+$/);
      if (label === EMPTY_CHANNEL_LABEL) empty += 1;
      else labels.add(label);
    }
    expect(empty).toBeGreaterThan(0);
    expect(labels.has("FB")).toBe(true);
    expect(labels.has("ვებ-გვერდი")).toBe(true);
    expect(labels.has("საბროკერო გადმომისამართება")).toBe(true);
  });
});
