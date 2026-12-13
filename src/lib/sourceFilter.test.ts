import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  UNSPECIFIED_SOURCE,
  applyDealNarrowing,
  commitSourceSelection,
  filterDealsBySource,
  listSourceOptions,
  sourceApplyLabel,
  sourceKey,
  sourceTriggerLabel,
} from "./sourceFilter";

type Row = {
  id: number;
  source_name: string | null;
  project: string;
  manager: string;
  day: string;
  stage: string;
  channel: string | null;
  info_channel: string | null;
};

const rows: Row[] = [
  { id: 1, source_name: "ზარი", project: "HISNI", manager: "ა", day: "2026-12-01", stage: "lead", channel: "FB", info_channel: "Insta" },
  { id: 2, source_name: "Facebook Lead", project: "HISNI", manager: "ბ", day: "2026-12-02", stage: "lead", channel: "FB", info_channel: "FB" },
  { id: 3, source_name: null, project: "GARDANI", manager: "ა", day: "2026-12-03", stage: "booked", channel: "ზარი", info_channel: "ზარი" },
  { id: 4, source_name: "", project: "HISNI", manager: "ა", day: "2026-11-01", stage: "lead", channel: "Web", info_channel: null },
  { id: 5, source_name: "   ", project: "HISNI", manager: "ა", day: "2026-12-04", stage: "lead", channel: "FB", info_channel: "ვებ-გვერდი" },
  { id: 6, source_name: "  ზარი  ", project: "MATIANI", manager: "გ", day: "2026-12-05", stage: "lead", channel: "Insta", info_channel: "Insta" },
  { id: 7, source_name: "WEBFORM", project: "HISNI", manager: "ა", day: "2026-12-06", stage: "lead", channel: null, info_channel: "ზარი" },
  { id: 8, source_name: "\n\t", project: "HISNI", manager: "ა", day: "2026-12-07", stage: "active", channel: "FB", info_channel: null },
];

const ids = (list: readonly { id: number }[]) => list.map((row) => row.id);

function assertSumInvariants(deals: readonly Row[], narrowing: Parameters<typeof applyDealNarrowing>[1]) {
  const narrowed = applyDealNarrowing(deals, narrowing);
  const options = listSourceOptions(narrowed).map((option) => option.key);
  const unfiltered = applyDealNarrowing(deals, { ...narrowing, sources: [] });
  const allPicked = applyDealNarrowing(deals, { ...narrowing, sources: options });
  expect(ids(allPicked).sort((a, b) => a - b)).toEqual(ids(unfiltered).sort((a, b) => a - b));

  const individual = options.map((key) => applyDealNarrowing(deals, { ...narrowing, sources: [key] }));
  const sum = individual.reduce((total, group) => total + group.length, 0);
  expect(sum).toBe(unfiltered.length);
  expect(new Set(individual.flatMap(ids)).size).toBe(unfiltered.length);

  if (options.length >= 2) {
    const subset = [options[0], options[options.length - 1]];
    const combined = applyDealNarrowing(deals, { ...narrowing, sources: subset });
    const parts = subset.reduce((total, key) => total + applyDealNarrowing(deals, { ...narrowing, sources: [key] }).length, 0);
    expect(combined.length).toBe(parts);
    expect(combined.length).toBeLessThanOrEqual(unfiltered.length);
  }
}

describe("წყაროს ნორმალიზება", () => {
  it("NULL, ცარიელი და ჰარეთესი ერთ გასაღებად იკეცება, დანარჩენი იჭრება", () => {
    expect(sourceKey(null)).toBe(UNSPECIFIED_SOURCE);
    expect(sourceKey(undefined)).toBe(UNSPECIFIED_SOURCE);
    expect(sourceKey("")).toBe(UNSPECIFIED_SOURCE);
    expect(sourceKey("   ")).toBe(UNSPECIFIED_SOURCE);
    expect(sourceKey("\n\t")).toBe(UNSPECIFIED_SOURCE);
    expect(sourceKey("  ზარი  ")).toBe("ზარი");
    expect(sourceKey("WEBFORM")).toBe("WEBFORM");
    expect(sourceKey("  UNKNOWN_ID  ")).toBe("UNKNOWN_ID");
  });

  it("უცნობი SOURCE_ID საკუთარ ვარიანტად რჩება და ცარიელი ბოლოში დგას", () => {
    const options = listSourceOptions(rows);
    const keys = options.map((option) => option.key);
    const named = keys.slice(0, -1);
    expect(keys[keys.length - 1]).toBe(UNSPECIFIED_SOURCE);
    expect(named).toEqual([...named].sort((a, b) => a.localeCompare(b, "ka")));
    expect(named).toEqual(expect.arrayContaining(["Facebook Lead", "WEBFORM", "ზარი"]));
    expect(options.find((option) => option.key === "ზარი")?.count).toBe(2);
    expect(options.find((option) => option.key === UNSPECIFIED_SOURCE)?.count).toBe(4);
    expect(options[options.length - 1]?.key).toBe(UNSPECIFIED_SOURCE);
  });
});

describe("წყაროს OR ფილტრი", () => {
  it("ცარიელი არჩევანი ყველა გარიგებას ტოვებს", () => {
    expect(ids(filterDealsBySource(rows, []))).toEqual(ids(rows));
  });

  it("რამდენიმე წყარო OR-ით ერთიანდება და არხს არ იყენებს", () => {
    expect(ids(filterDealsBySource(rows, ["ზარი", UNSPECIFIED_SOURCE]))).toEqual([1, 3, 4, 5, 6, 8]);
    expect(ids(filterDealsBySource(rows, ["ზარი"]))).toEqual([1, 6]);
    expect(ids(filterDealsBySource(rows, [UNSPECIFIED_SOURCE]))).toEqual([3, 4, 5, 8]);
    expect(ids(filterDealsBySource(rows, ["WEBFORM"]))).toEqual([7]);
  });

  it("გასუფთავება ცარიელ არჩევანს აბრუნებს და ფილტრს ხსნის", () => {
    const selected = ["ზარი"];
    const reset = commitSourceSelection([], listSourceOptions(rows).map((option) => option.key));
    expect(reset).toEqual([]);
    expect(filterDealsBySource(rows, selected).length).toBeLessThan(rows.length);
    expect(filterDealsBySource(rows, reset)).toEqual(filterDealsBySource(rows, []));
    expect(applyDealNarrowing(rows, { project: "HISNI", sources: reset }).length)
      .toBe(applyDealNarrowing(rows, { project: "HISNI" }).length);
  });

  it("ყველა ვარიანტის დადასტურება ცარიელ არჩევანად ინახება", () => {
    const keys = listSourceOptions(rows).map((option) => option.key);
    expect(commitSourceSelection(keys, keys)).toEqual([]);
    expect(commitSourceSelection(["ზარი", "WEBFORM"], keys)).toEqual(keys.filter((key) => key === "ზარი" || key === "WEBFORM"));
    expect(commitSourceSelection(["ზარი"], keys)).toEqual(["ზარი"]);
  });
});

describe("BA ინვარიანტები", () => {
  it("დაუფილტრავი ემთხვევა ყველა ვარიანტის მონიშვნას, ჯამი კი თითოეულის ჯამს", () => {
    assertSumInvariants(rows, {});
  });

  it("იგივე ჯამი რჩება პროექტთან, მენეჯერთან, თარიღთან და ეტაპთან AND-ის შემდეგ", () => {
    assertSumInvariants(rows, { project: "HISNI", manager: "ა", from: "2026-12-01", to: "2026-12-31", stage: "lead" });
    assertSumInvariants(rows, { project: "HISNI", from: "2026-12-01", to: "2026-12-08" });
    assertSumInvariants(rows, { manager: "ა", stage: "booked" });
  });

  it("თარიღისა და ეტაპის შიგნით ცარიელი წყარო ჩვეულებრივი ვარიანტია", () => {
    const narrowing = { project: "HISNI", manager: "ა", from: "2026-12-01", to: "2026-12-31" };
    const unfiltered = applyDealNarrowing(rows, narrowing);
    const onlyBlank = applyDealNarrowing(rows, { ...narrowing, sources: [UNSPECIFIED_SOURCE] });
    const onlyCall = applyDealNarrowing(rows, { ...narrowing, sources: ["ზარი"] });
    expect(ids(unfiltered).sort((a, b) => a - b)).toEqual([1, 5, 7, 8]);
    expect(ids(onlyBlank)).toEqual([5, 8]);
    expect(ids(onlyCall)).toEqual([1]);
    expect(onlyBlank.length + onlyCall.length + applyDealNarrowing(rows, { ...narrowing, sources: ["WEBFORM"] }).length).toBe(unfiltered.length);
  });
});

describe("წყაროს სტილის კონტრაქტი", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  it("ტრიგერი, ფურცელი და პოპოვერი სპეციფიკაციის ზომებს იცავს", () => {
    const trigger = css.slice(css.indexOf(".source-trigger {"), css.indexOf(".source-trigger.has-clear"));
    expect(trigger).toContain("height: 44px");
    expect(trigger).toContain("min-width: 190px");
    expect(css).toContain("max-height: 75vh");
    expect(css).toContain("border-radius: 16px 16px 0 0");
    expect(css).toContain("width: 300px");
    expect(css).toContain("max-height: 380px");
    expect(css.slice(css.indexOf(".source-search {"), css.indexOf(".source-actions"))).toContain("font-size: 16px");
    expect(css.slice(css.indexOf(".source-option {"), css.indexOf(".source-option:hover"))).toContain("min-height: 44px");
    expect(css.slice(css.indexOf(".source-badge {"), css.indexOf(".source-clear"))).toContain("background: var(--bl-red)");
    const mobile = css.slice(css.lastIndexOf("@media (max-width: 860px)"));
    expect(mobile).toContain(".filters .source-filter");
    expect(mobile).toContain("width: 100%");
    expect(mobile).toContain("min-width: 0");
  });
});

describe("ტრიგერის წარწერა", () => {
  it("0, 1 და 2+ არჩევანს სხვადასხვა ტექსტით აჩვენებს", () => {
    expect(sourceTriggerLabel([])).toBe("წყარო: ყველა");
    expect(sourceTriggerLabel(["ზარი"])).toBe("წყარო: ზარი");
    expect(sourceTriggerLabel(["ზარი", "WEBFORM"])).toBe("წყარო");
    expect(sourceApplyLabel([], ["ზარი"])).toBe("გამოყენება — ყველა");
    expect(sourceApplyLabel(["ზარი", "WEBFORM"], ["ზარი", "WEBFORM"])).toBe("გამოყენება — ყველა");
    expect(sourceApplyLabel(["ზარი"], ["ზარი", "WEBFORM"])).toBe("გამოყენება (1)");
    expect(sourceApplyLabel([UNSPECIFIED_SOURCE], [UNSPECIFIED_SOURCE, "ზარი"])).toBe("გამოყენება (1)");
  });
});
