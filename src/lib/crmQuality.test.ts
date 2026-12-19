import { describe, expect, it } from "vitest";
import {
  cardSections, dealProject, enumTexts, filledOrds, findDuplicates, isDueQuality, isFilled, nameKey, normEmail, normPersonalNo, normPhone, qualityFields,
} from "../../supabase/functions/_shared/crmQuality";
import { MODULE_KEYS, REPORT_MODULE } from "./domain";
import { decide, fieldStats, parseQualityPayload, qualityBands, qualityKpi, qualityRpcArgs, sectionFields, sectionStats, dupShare, demoQualityPayload } from "./crmQuality";

describe("IT & CRM მოდული", () => {
  it("crm_data_quality ზის itcrm მოდულზე", () => {
    expect(MODULE_KEYS).toContain("itcrm");
    expect(REPORT_MODULE.crm_data_quality).toBe("itcrm");
  });
});

describe("isFilled", () => {
  it("ცარიელი, 0 და მოუნიშნავი ჩეკბოქსი — ცარიელია", () => {
    expect(isFilled(null, "string")).toBe(false);
    expect(isFilled("", "string")).toBe(false);
    expect(isFilled([], "enumeration")).toBe(false);
    expect(isFilled("0", "double")).toBe(false);
    expect(isFilled("0|GEL", "money")).toBe(false);
    expect(isFilled("0", "boolean")).toBe(false);
    expect(isFilled("N", "char")).toBe(false);
    expect(isFilled([{ VALUE: "" }], "crm_multifield")).toBe(false);
  });
  it("მნიშვნელობა — შევსებულია", () => {
    expect(isFilled("ა", "string")).toBe(true);
    expect(isFilled("12.5", "double")).toBe(true);
    expect(isFilled("1", "boolean")).toBe(true);
    expect(isFilled(["420"], "enumeration")).toBe(true);
    expect(isFilled([{ VALUE: "+995 555 12 34 56" }], "crm_multifield")).toBe(true);
  });
});

describe("qualityFields", () => {
  it("ძველი ველი ინარჩუნებს ნომერს, ახალი ბოლოში ემატება, წაშლილი არააქტიური ხდება", () => {
    const rows = qualityFields("D", { TITLE: { type: "string", title: "სახელი" }, UF_CRM_2: { type: "string", listLabel: "ახალი" } }, [{ code: "TITLE", ord: 0 }, { code: "UF_CRM_1", ord: 1 }]);
    expect(rows.find((r) => r.code === "TITLE")).toMatchObject({ ord: 0, custom: false, active: true });
    expect(rows.find((r) => r.code === "UF_CRM_2")).toMatchObject({ ord: 2, custom: true, label: "ახალი" });
    expect(rows.find((r) => r.code === "UF_CRM_1")).toMatchObject({ ord: 1, active: false });
    expect(filledOrds({ TITLE: "x", UF_CRM_2: "", UF_CRM_1: "y" }, rows)).toEqual([0]);
  });
});

describe("პროექტი", () => {
  it("„პროექტი“, ცარიელზე „სასურველი პროექტი“", () => {
    expect(dealProject(["Hisni III"], [])).toBe("HISNI");
    expect(dealProject([], ["Gardani Real estate"])).toBe("GARDANI");
    expect(dealProject(["SAKENI", "MATIANI"], [])).toBe("MULTI");
    expect(dealProject([], [])).toBe("NONE");
    expect(dealProject(["Unknown"], [])).toBe("OTHER");
    expect(dealProject(["ლიბრეტო"], [])).toBe("LIBRETTO");
    expect(enumTexts(["10", "11"], [{ ID: 10, VALUE: "SAKENI" }])).toEqual(["SAKENI", "11"]);
  });
});

describe("ნორმალიზაცია", () => {
  it("ტელეფონი, ელფოსტა, პირადი ნომერი", () => {
    expect(normPhone("+995 555 12-34-56")).toBe("555123456");
    expect(normPhone("00995555123456")).toBe("555123456");
    expect(normPhone("555123456")).toBe("555123456");
    expect(normPhone("123")).toBeNull();
    expect(normEmail(" A@B.GE ")).toBe("a@b.ge");
    expect(normEmail("nope")).toBeNull();
    expect(normPersonalNo("01 001 012345")).toBe("01001012345");
  });
  it("სახელი: ქართული = ლათინური, რიგი არ მოქმედებს", () => {
    expect(nameKey("გიორგი", null, "ბერიძე")).toBe(nameKey("Beridze", "", "Giorgi"));
    expect(nameKey("ხატია")).toBe(nameKey("Xatia"));
    expect(nameKey("")).toBeNull();
  });
});

describe("findDuplicates", () => {
  it("პირადი ნომერი, ტელეფონი + სახელი, ელფოსტა + სახელი; შესამოწმებელი", () => {
    const r = findDuplicates([
      { id: 1, pn: "a", phones: [], emails: [], name: null },
      { id: 5, pn: "a", phones: ["p1"], emails: [], name: "x" },
      { id: 7, pn: null, phones: ["p1"], emails: [], name: "x" },
      { id: 9, pn: null, phones: ["p1"], emails: [], name: "y" },
      { id: 11, pn: null, phones: [], emails: ["e"], name: "z" },
      { id: 12, pn: null, phones: [], emails: ["e"], name: "z" },
      { id: 13, pn: null, phones: [], emails: ["e"], name: "w" },
    ]);
    expect(r.groups.get(7)).toEqual({ group: 1, how: 2 });
    expect(r.groups.get(5)?.how).toBe(3);
    expect(r.groups.get(12)).toEqual({ group: 11, how: 4 });
    expect(r.groups.has(9)).toBe(false);
    expect(r.groups.has(13)).toBe(false);
    expect([...r.suspects]).toEqual([9]);
  });
});

describe("cardSections", () => {
  it("სექციები რიგით + ბარათზე არგამოტანილი UF ველები", () => {
    const s = cardSections("D0", [{ name: "main", title: "ძირითადი", type: "section", elements: [{ name: "TITLE" }, { name: "UF_A" }] }], ["UF_A", "UF_B"]);
    expect(s).toEqual([
      { layout: "D0", so: 0, section: "ძირითადი", fo: 0, code: "TITLE" },
      { layout: "D0", so: 0, section: "ძირითადი", fo: 1, code: "UF_A" },
      { layout: "D0", so: 99, section: "კარტაზე არ ჩანს", fo: 0, code: "UF_B" },
    ]);
  });
  it("ციკლი 20 საათში ერთხელ", () => {
    expect(isDueQuality(null)).toBe(true);
    expect(isDueQuality(new Date(Date.now() - 3600_000).toISOString())).toBe(false);
    expect(isDueQuality(new Date(Date.now() - 21 * 3600_000).toISOString())).toBe(true);
  });
});

describe("რეპორტის დათვლა", () => {
  const p = parseQualityPayload({
    fields: [["D", 0, "TITLE", "სახელი", "string", false], ["D", 1, "UF_A", "ა", "string", true], ["D", 2, "UF_B", "ბ", "string", true], ["C", 0, "UF_C", "გ", "string", true]],
    sections: [["D0", 0, "ძირითადი", 0, "UF_A"], ["D3", 0, "ხელშეკრულება", 0, "UF_B"], ["C", 99, "კარტაზე არ ჩანს", 0, "UF_C"]],
    totals: { deals: 100, sales: 80, after: 20, contacts: 50 },
    deal_fill: [[0, 80, 20, 100], [1, 40, 0, 40], [2, 0, 19, 19]],
    contact_fill: [],
    dup: { contacts: 50, dup_records: 6, dup_groups: 3 },
  });
  const stats = fieldStats(p);
  it("ფანელების უკეთესი % წყვეტს", () => {
    expect(stats.find((r) => r.code === "UF_A")).toMatchObject({ pctSales: 50, pctAfter: 0, decision: "კანდიდატი" });
    expect(stats.find((r) => r.code === "UF_B")).toMatchObject({ pctAfter: 95, decision: "რჩება" });
    expect(stats.find((r) => r.code === "UF_C")).toMatchObject({ pctContact: 0, decision: "უქმდება", flag: "საერთოდ ცარიელია" });
    expect(stats.find((r) => r.code === "TITLE")?.decision).toBe("სისტემური");
    expect(qualityKpi(stats)).toEqual({ custom: 3, cancel: 1, zero: 1, candidate: 1, keep: 1 });
    expect(qualityBands(stats)[1]).toEqual({ group: "დილი · After Sale", lt50: 1, mid: 0, ge90: 1 });
    expect(decide(true, null)).toBe("არ დათვლილა");
  });
  it("სექციები და დუბლიკატების წილი", () => {
    const st = sectionStats(sectionFields(p, stats));
    expect(st.map((s) => [s.layout, s.avg])).toEqual([["C", 0], ["D0", 50], ["D3", 95]]);
    expect(dupShare(p.dup)).toEqual({ extra: 3, extraPct: 6 });
  });
  it("ფილტრი → RPC პარამეტრები", () => {
    expect(qualityRpcArgs({ project: "HISNI", manager: "12", year: "2026", month: "3", from: "2026-01-01", to: "bad" }))
      .toEqual({ p_project: "HISNI", p_manager: 12, p_year: 2026, p_month: 3, p_from: "2026-01-01", p_to: null });
  });
  it("სადემო მონაცემი იკითხება", () => {
    expect(fieldStats(parseQualityPayload(demoQualityPayload())).length).toBeGreaterThan(30);
  });
});

describe("CRM quality filters: year/month vs date range", async () => {
  const { setQualityFilter, EMPTY_QUALITY_FILTERS } = await import("./crmQuality");
  it("choosing a year clears the date range", () => {
    const f = { ...EMPTY_QUALITY_FILTERS, from: "2026-01-01", to: "2026-02-01" };
    expect(setQualityFilter(f, "year", "2025")).toMatchObject({ year: "2025", from: "", to: "" });
  });
  it("choosing a date clears year and month", () => {
    const f = { ...EMPTY_QUALITY_FILTERS, year: "2026", month: "3" };
    expect(setQualityFilter(f, "from", "2026-03-05")).toMatchObject({ from: "2026-03-05", year: "", month: "" });
  });
  it("clearing a field touches nothing else", () => {
    const f = { ...EMPTY_QUALITY_FILTERS, year: "2026", project: "SAK" };
    expect(setQualityFilter(f, "month", "")).toEqual({ ...f, month: "" });
  });
});
