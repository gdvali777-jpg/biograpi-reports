import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AGING_AMBER_MINUTES,
  AGING_RED_MINUTES,
  agingTone,
  buildDefectiveContracts,
  contiguousDefectiveEntry,
  createdDirectlyInDefective,
  defectiveDaily,
  defectiveKpis,
  fmtBusinessAging,
  resolveEnteredStageAt,
  type DefectiveDeal,
  type DefectiveHistory,
} from "./defectiveContracts";
import { makeCalendar, workMinutes } from "./worktime";

const cal = makeCalendar();
const holidayCal = makeCalendar(undefined, ["2026-12-08"]);
const NOW = Date.parse("2026-12-13T12:00:00+04:00");
const t = (iso: string) => Date.parse(iso);

function deal(partial: Partial<DefectiveDeal> & Pick<DefectiveDeal, "id" | "stage_id">): DefectiveDeal {
  return {
    category_id: 0,
    project: "HISNI",
    assigned_name: "მენეჯერი ა",
    source_id: "CALL",
    source_name: "ზარი",
    floor: "4",
    apartment: "12",
    amount: 100000,
    currency: "USD",
    date_create: "2026-10-01T06:00:00.000Z",
    type_id: "SALE",
    contact_name: "ნინო ბერიძე",
    personal_id: "01001000123",
    ...partial,
  };
}

function hist(id: number, dealId: number, stage: string, at: string, extra: Partial<DefectiveHistory> = {}): DefectiveHistory {
  return { id, deal_id: dealId, stage_id: stage, category_id: 0, type_id: 2, created_time: at, ...extra };
}

describe("UC_JZUOYF ჭრილი პერიოდის გარეშე", () => {
  const october = deal({ id: 1, stage_id: "UC_JZUOYF", date_create: "2026-10-04T06:00:00.000Z", amount: 80000 });
  const november = deal({
    id: 2, stage_id: "UC_JZUOYF", project: "GARDANI", assigned_name: "მენეჯერი ბ",
    source_id: "WEB", source_name: "ვებ-გვერდი", amount: 50000, date_create: "2026-11-02T06:00:00.000Z",
  });
  const otherStage = deal({ id: 3, stage_id: "UC_TDFF5K", grp: "contracted", amount: 90000 });
  const otherPipe = deal({ id: 4, stage_id: "UC_JZUOYF", category_id: 3, grp: "contracted" });
  const misgrouped = deal({ id: 5, stage_id: "UC_JZUOYF", grp: "lead", project: "SAKENI", source_id: "BROKER", source_name: "ბროკერი", amount: 20000 });
  const history = [
    hist(1, 1, "UC_JZUOYF", "2026-10-04T06:00:00.000Z"),
    hist(2, 2, "UC_JZUOYF", "2026-11-02T06:00:00.000Z"),
    hist(3, 3, "UC_JZUOYF", "2026-10-01T06:00:00.000Z"),
    hist(4, 3, "UC_TDFF5K", "2026-10-20T06:00:00.000Z"),
    hist(5, 5, "UC_JZUOYF", "2026-12-01T06:00:00.000Z"),
  ];

  it("ოქტომბერი და ნოემბერი დეკემბრის ფანჯარაშიც რჩება და contracted ჯგუფი საკმარისი არ არის", () => {
    const rows = buildDefectiveContracts({
      deals: [october, november, otherStage, otherPipe, misgrouped],
      history,
      cal,
      now: NOW,
      period: { from: "2026-12-01T00:00:00+04:00", to: "2026-12-31T23:59:59.999+04:00" },
    });
    expect(rows.map((row) => row.id).sort((a, b) => a - b)).toEqual([1, 2, 5]);
    expect(rows.find((row) => row.id === 3)).toBeUndefined();
    expect(rows.find((row) => row.id === 4)).toBeUndefined();
  });

  it("პროექტი, მენეჯერი და წყაროს მრავალარჩევანი (sourceKey) ერთად მოქმედებს", () => {
    const rows = buildDefectiveContracts({
      deals: [october, november, misgrouped],
      history,
      cal,
      now: NOW,
      filters: { project: "HISNI", manager: "მენეჯერი ა", sourceKeys: ["ზარი", "ბროკერი"] },
    });
    expect(rows.map((row) => row.id)).toEqual([1]);
    const many = buildDefectiveContracts({
      deals: [october, november, misgrouped],
      history,
      cal,
      now: NOW,
      filters: { sourceKeys: ["ვებ-გვერდი", "ბროკერი"] },
    });
    expect(many.map((row) => row.id).sort((a, b) => a - b)).toEqual([2, 5]);
    expect(many.find((row) => row.id === 5)?.sourceKey).toBe("ბროკერი");
  });
});

describe("უწყვეტი ყოფნა და ხელახალი შესვლა", () => {
  it("94102: UC_JZUOYF → UC_TDFF5K → UC_JZUOYF ითვლის ბოლო შესვლიდან", () => {
    const history = [
      hist(10, 94102, "UC_JZUOYF", "2026-10-02T06:00:00.000Z"),
      hist(11, 94102, "UC_TDFF5K", "2026-10-20T06:00:00.000Z"),
      hist(12, 94102, "UC_JZUOYF", "2026-11-18T07:30:00.000Z"),
    ];
    expect(contiguousDefectiveEntry(history)).toBe("2026-11-18T07:30:00.000Z");
    const rows = buildDefectiveContracts({
      deals: [deal({ id: 94102, stage_id: "UC_JZUOYF", raw: { MOVED_TIME: "2026-10-02T10:00:00+04:00" } })],
      history,
      cal,
      now: NOW,
    });
    expect(rows[0].enteredAt).toBe("2026-11-18T07:30:00.000Z");
  });

  it("იგივე დროისას id-ის რიგი წყვეტს, სხვა მილსადენის ისტორია კი არა", () => {
    const history = [
      hist(1, 1, "UC_TDFF5K", "2026-11-01T10:00:00+04:00"),
      hist(2, 1, "UC_JZUOYF", "2026-11-01T10:00:00+04:00"),
      hist(3, 1, "C3:WON", "2026-11-03T10:00:00+04:00", { category_id: 3 }),
      hist(4, 1, "UC_JZUOYF", "2026-11-05T10:00:00+04:00"),
    ];
    expect(contiguousDefectiveEntry(history)).toBe("2026-11-01T10:00:00+04:00");
    const stayed = [
      hist(1, 1, "UC_JZUOYF", "2026-11-01T10:00:00+04:00"),
      hist(2, 1, "UC_JZUOYF", "2026-11-05T10:00:00+04:00"),
    ];
    expect(contiguousDefectiveEntry(stayed)).toBe("2026-11-01T10:00:00+04:00");
  });

  it("სხვა ეტაპზე გადასვლა სიიდან იღებს — გასწორება ნებისმიერი შემდეგი სტატუსია", () => {
    const rows = buildDefectiveContracts({
      deals: [deal({ id: 8, stage_id: "UC_41XZPE" })],
      history: [
        hist(1, 8, "UC_JZUOYF", "2026-11-01T06:00:00.000Z"),
        hist(2, 8, "UC_41XZPE", "2026-11-20T06:00:00.000Z"),
      ],
      cal,
      now: NOW,
    });
    expect(rows).toEqual([]);
  });
});

describe("თარიღის სარეზერვო წესი", () => {
  it("ისტორიის გარეშე MOVED_TIME პირველია, date_create კი მხოლოდ type_id = 1-ზე", () => {
    const moved = deal({ id: 1, stage_id: "UC_JZUOYF", raw: { MOVED_TIME: "2026-10-05T14:00:00+04:00" }, type_id: 1 });
    expect(resolveEnteredStageAt(moved, [])).toBe(new Date("2026-10-05T14:00:00+04:00").toISOString());
    const column = deal({ id: 2, stage_id: "UC_JZUOYF", moved_time: "2026-11-03T15:00:00+04:00" });
    expect(resolveEnteredStageAt(column, [])).toBe(new Date("2026-11-03T15:00:00+04:00").toISOString());
    const created = deal({ id: 3, stage_id: "UC_JZUOYF", type_id: 1, date_create: "2026-10-06T06:00:00.000Z" });
    expect(createdDirectlyInDefective(created, [])).toBe(true);
    expect(resolveEnteredStageAt(created, [])).toBe("2026-10-06T06:00:00.000Z");
    const notDirect = deal({ id: 4, stage_id: "UC_JZUOYF", type_id: "SALE", date_create: "2026-10-06T06:00:00.000Z" });
    expect(resolveEnteredStageAt(notDirect, [])).toBeNull();
    const bornElsewhere = deal({ id: 5, stage_id: "UC_JZUOYF", type_id: 1, date_create: "2026-10-06T06:00:00.000Z" });
    const otherBirth = [hist(1, 5, "NEW", "2026-09-01T06:00:00.000Z", { type_id: 1, created_time: "not-a-date" })];
    expect(createdDirectlyInDefective(bornElsewhere, otherBirth)).toBe(false);
    expect(resolveEnteredStageAt(bornElsewhere, otherBirth)).toBeNull();
  });

  it("არავალიდური MOVED_TIME ცდება, უცნობი თარიღი სიაში რჩება და KPI-დან ამოვარდება", () => {
    const unknown = deal({ id: 7, stage_id: "UC_JZUOYF", raw: { MOVED_TIME: "ხვალ" }, type_id: "SALE", amount: 40000 });
    const rows = buildDefectiveContracts({ deals: [unknown], history: [], cal, now: NOW });
    expect(rows).toHaveLength(1);
    expect(rows[0].enteredAt).toBeNull();
    expect(rows[0].businessMinutes).toBeNull();
    expect(rows[0].tone).toBe("unknown");
    const kpis = defectiveKpis(rows, NOW);
    expect(kpis.count).toBe(1);
    expect(kpis.usd).toBe(40000);
    expect(kpis.avg).toBeNull();
    expect(kpis.median).toBeNull();
    expect(kpis.max).toBeNull();
    expect(kpis.addedToday).toBe(0);
  });
});

describe("სამუშაო საათები, ბეიჯი და დღის ჭრილი", () => {
  it("ორშ–პარ 10:00–18:00, დასვენება აკლდება, ზღვრებია <8სთ, 8–24სთ და >24სთ", () => {
    const from = t("2026-12-07T10:00:00+04:00");
    const shortTo = t("2026-12-07T16:20:00+04:00");
    const shortMin = workMinutes(from, shortTo, cal);
    expect(shortMin).toBe(380);
    expect(fmtBusinessAging(shortMin)).toBe("6 სთ 20 წთ");
    expect(agingTone(shortMin)).toBe("neutral");

    const midTo = t("2026-12-08T13:00:00+04:00");
    const midMin = workMinutes(from, midTo, cal);
    expect(fmtBusinessAging(midMin)).toBe("1 სამ. დღე 3 სთ");
    expect(agingTone(AGING_AMBER_MINUTES)).toBe("warn");
    expect(agingTone(AGING_RED_MINUTES)).toBe("warn");
    expect(agingTone(midMin)).toBe("warn");

    const longTo = t("2026-12-11T11:00:00+04:00");
    const plain = workMinutes(from, longTo, cal);
    const withHoliday = workMinutes(from, longTo, holidayCal);
    expect(plain - withHoliday).toBe(480);
    expect(withHoliday).toBeGreaterThan(AGING_RED_MINUTES);
    expect(agingTone(withHoliday)).toBe("bad");
    expect(fmtBusinessAging(2 * 480 + 3 * 60)).toBe("2 სამ. დღე 3 სთ");
  });

  it("დღის ჯგუფი თბილისის კალენდარული თარიღია, 18:00-ის შემდეგაც, ცარიელი დღის გარეშე", () => {
    const late = deal({ id: 1, stage_id: "UC_JZUOYF", amount: 10000 });
    const next = deal({ id: 2, stage_id: "UC_JZUOYF", amount: 25000 });
    const today = deal({ id: 3, stage_id: "UC_JZUOYF", amount: 5000 });
    const rows = buildDefectiveContracts({
      deals: [late, next, today],
      history: [
        hist(1, 1, "UC_JZUOYF", "2026-12-11T15:30:00Z"),
        hist(2, 2, "UC_JZUOYF", "2026-12-13T07:00:00Z"),
        hist(3, 3, "UC_JZUOYF", "2026-12-13T06:00:00Z"),
      ],
      cal,
      now: NOW,
    });
    const days = defectiveDaily(rows);
    expect(days.map((day) => day.label)).toEqual(["11.12", "13.12"]);
    expect(days[0]).toMatchObject({ day: "2026-12-11", count: 1, usd: 10000 });
    expect(days[1]).toMatchObject({ count: 2, usd: 30000 });
    expect(days.some((day) => day.day === "2026-12-12")).toBe(false);
    const kpis = defectiveKpis(rows, NOW);
    expect(kpis.addedToday).toBe(2);
    expect(kpis.count).toBe(3);
    expect(rows.map((row) => row.id)).toEqual([1, 2, 3]);
  });

  it("ცარიელი სნეპშოტის KPI არის —", () => {
    const kpis = defectiveKpis([], NOW);
    expect(kpis).toEqual({ count: 0, usd: 0, addedToday: 0, avg: null, median: null, max: null });
    expect(fmtBusinessAging(kpis.avg)).toBe("—");
    expect(fmtBusinessAging(kpis.median)).toBe("—");
    expect(fmtBusinessAging(kpis.max)).toBe("—");
    expect(defectiveDaily([])).toEqual([]);
  });
});

describe("SLA ბლოკის განლაგება", () => {
  const ui = readFileSync(new URL("../pages/sales/DefectiveContracts.tsx", import.meta.url), "utf8");
  const sla = readFileSync(new URL("../pages/sales/BookingSlaReport.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  it("ცალკე ტაბის ნაცვლად SLA-ის თავში დგას და 390px-ზე ბადე 2×2-ია", () => {
    expect(ui).toContain("დახარვეზებული ხელშეკრულებები (მიმდინარე მდგომარეობა)");
    expect(ui).toContain("მიმდინარე მდგომარეობა · დრო ითვლება სამუშაო საათებით (ორშ–პარ, 10:00–18:00, თბილისი) · გასწორება = ნებისმიერ შემდეგ სტატუსზე გადასვლა");
    expect(ui).toContain("ამჟამად დახარვეზებული ხელშეკრულებები არ არის");
    expect(ui).toContain("მონაცემები");
    expect(ui).toContain("canViewPii");
    expect(ui).not.toContain("personal_id");
    expect(sla.indexOf("<DefectiveContracts />")).toBeGreaterThan(-1);
    expect(sla.indexOf("<DefectiveContracts />")).toBeLessThan(sla.indexOf("ყოველდღიური ჯავშანი"));
    expect(sla).not.toContain("defect-tab");
    expect(css).toContain("grid-template-columns: repeat(4, minmax(0, 1fr))");
    expect(css).toContain(".defect-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }");
    expect(css).toContain(".defect-chart { height: 200px; }");
    expect(css).toContain(".defect-mobile { display: grid;");
    expect(css).toContain(".defect-desktop { display: none; }");
  });
});

describe("deals_safe_page მიგრაცია", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261213000002_deals_safe_defective_contracts.sql", import.meta.url), "utf8");

  it("ხელმოწერას ინარჩუნებს, UC_JZUOYF-ს ფანჯარას გარეთ ტოვებს და anon-ს არ აძლევს", () => {
    expect(sql).toContain("p_include_active_booked boolean default false");
    expect(sql).toContain("d.stage_id = 'UC_JZUOYF'");
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public");
    expect(sql).toContain("revoke all on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) from public, anon;");
    expect(sql).toContain("grant execute on function public.deals_safe_page(bigint, int, timestamptz, timestamptz, boolean) to authenticated, service_role;");
    expect(sql).not.toMatch(/grant execute on function public\.deals_safe_page\([\s\S]*to anon/i);
    expect(sql).toContain("public.bx_timestamptz(d.raw->>'MOVED_TIME') as moved_time");
  });
});
