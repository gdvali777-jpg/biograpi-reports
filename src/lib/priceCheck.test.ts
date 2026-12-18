import { describe, expect, it } from "vitest";
import { catalogRow, pageFloorsAndBlocks, priceCheckDue, propValue, siteBedrooms, siteMoney, sitePathIds, siteRows } from "../../supabase/functions/_shared/priceCheck";

describe("price check — Bitrix catalog row", () => {
  it("reads crm.product.list property objects", () => {
    const r = catalogRow({
      ID: "53175", NAME: "თაბორი", PRICE: "148428.00", CURRENCY_ID: "USD", ACTIVE: "Y",
      PROPERTY_70: { valueId: "1", value: "hisni" }, PROPERTY_71: { value: "HISNI1" }, PROPERTY_73: { value: "6" },
      PROPERTY_74: { value: " 1 " }, PROPERTY_75: { value: "3" }, PROPERTY_84: { value: "106.02" }, PROPERTY_85: { value: "2200" },
      PROPERTY_120: { value: "თავისუფალი" }, PROPERTY_180: null,
    }, "2026-12-18T00:00:00Z");
    expect(r).toMatchObject({ id: 53175, project: "HISNI", block: "HISNI1", floor: "6", apt_no: "1", rooms: 3, bedrooms: null, area_total: 106.02, ppm: 2200, price: 148428, status: "თავისუფალი" });
  });
  it("takes the first value of a multiple property", () => {
    expect(propValue([{ value: "A" }, { value: "B" }])).toBe("A");
    expect(propValue([])).toBeNull();
  });
});

describe("price check — site catalogue", () => {
  it("parses money, layout types and page paths", () => {
    expect(siteMoney("2200|USD")).toEqual({ value: 2200, currency: "USD" });
    expect(siteMoney("2612.5|")).toEqual({ value: 2612.5, currency: null });
    expect(siteBedrooms("studio")).toBe(0);
    expect(siteBedrooms("twobedroom")).toBe(2);
    expect(siteBedrooms("x")).toBeNull();
    expect(sitePathIds("block-hisni-apartments/4-318-217")).toEqual({ projectId: 4, blockId: 318 });
    expect(sitePathIds(null)).toEqual({ projectId: null, blockId: null });
  });
  it("builds rows for apartments only, with floor and block from the project page", () => {
    const page = { blocks: [{ data: { data_bindings: [
      { name: "floors", binding: { data: [{ id: 977, block_id: 318, number: "6" }] } },
      { name: "blocks", binding: { data: [{ id: 318, project_id: 4, code: "HISNI1", name: "ჰისნი" }] } },
    ] } }] };
    const { floors, blocks } = pageFloorsAndBlocks(page);
    const rows = siteRows({
      apartments: [
        { id: 3418, floor_id: 977, type_id: 1630, number: "1", price: "233244", price_per_m2: "2200|", terrace_price: "2200|", space: "106.02", status_id: 17, property_type: "ბინა", page_path: "block-hisni-apartments/4-318-1" },
        { id: 9, floor_id: 977, type_id: null, number: "P1", price: "20000", price_per_m2: "", space: "", status_id: 17, property_type: "პარკინგი", page_path: "x/4-318-P1" },
      ],
      types: [{ id: 1630, type_id: 6, project_id: 4, name: "თაბორი" }],
      status: [{ id: 6, name: "twobedroom" }, { id: 17, name: "Available", extra_attributes: { title: "თავისუფალი" } }],
      projects: [{ id: 4, name: "ჰისნი" }],
    }, new Map(floors.map((f) => [f.id, f])), new Map(blocks.map((b) => [b.id, b])), "t");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 3418, project_code: "HISNI", block_code: "HISNI1", floor: "6", apt_no: "1", type_name: "თაბორი", bedrooms: 2, status: "თავისუფალი", price: 233244, ppm: 2200, area: 106.02 });
  });
  it("runs once a day", () => {
    const now = Date.parse("2026-12-18T22:00:00Z");
    expect(priceCheckDue(null, now)).toBe(true);
    expect(priceCheckDue("2026-12-18T10:00:00Z", now)).toBe(false);
    expect(priceCheckDue("2026-12-17T22:00:00Z", now)).toBe(true);
  });
});

import { readFileSync } from "node:fs";
import { bitrixBedrooms, blockCell, demoPriceCheckPayload, parsePriceCheck, priceCheckSummary } from "./priceCheck";
import { REPORT_KEYS, REPORT_MODULE } from "./domain";

const row = (over: Partial<Record<number, unknown>> = {}) => {
  const r: unknown[] = ["HISNI", 3418, 54200, "block-hisni-apartments/4-318-1", "1", "თაბორი", "თავისუფალი", "თავისუფალი",
    "HISNI1", "HISNI1", "6", "6", 233244, 233244.4, 2200, 2200, 106.02, 106.02, 2, 2, null];
  for (const [k, v] of Object.entries(over)) r[Number(k)] = v;
  return r;
};

describe("price check — OK / DIFF rules", () => {
  it("all fields equal → OK, no diffs", () => {
    const [r] = parsePriceCheck({ synced_at: null, blocks: { HISNI: 3 }, rows: [row()] });
    expect(r.diffs).toBe(0);
    expect(Object.values(r.cells).every((c) => c.verdict === "OK")).toBe(true);
  });
  it("price over $1, floor, status and area differences → DIFF", () => {
    const [r] = parsePriceCheck({ synced_at: null, blocks: { HISNI: 3 }, rows: [row({ 13: 233300, 11: "7", 7: "დაჯავშნილი", 17: 106.2 })] });
    expect(r.cells.price.verdict).toBe("DIFF");
    expect(r.cells.floor.verdict).toBe("DIFF");
    expect(r.cells.status.verdict).toBe("DIFF");
    expect(r.cells.area.verdict).toBe("DIFF");
    expect(r.cells.ppm.verdict).toBe("OK");
    expect(r.diffs).toBe(4);
  });
  it("empty Bitrix block is OK only in single-block projects", () => {
    expect(blockCell("SAKENI", "SAKENI", null, 1).verdict).toBe("OK");
    expect(blockCell("HISNI", "HISNI1", null, 3).verdict).toBe("DIFF");
    expect(blockCell("HISNI", "hisni2", "HISNI2", 3).verdict).toBe("OK");
  });
  it("bedrooms: PROPERTY_180 first, else rooms − 1 (Libretto: rooms as-is)", () => {
    expect(bitrixBedrooms("HISNI", 2, 3)).toBe(2);
    expect(bitrixBedrooms("MATIANI", null, 3)).toBe(2);
    expect(bitrixBedrooms("LIBRETTO", null, 1)).toBe(1);
    expect(bitrixBedrooms("GARDANI", null, null)).toBeNull();
    const [r] = parsePriceCheck({ synced_at: null, blocks: {}, rows: [row({ 0: "GARDANI", 8: "GARDANI", 9: "GARDANI", 18: null, 19: null, 20: null })] });
    expect(r.cells.rooms.verdict).toBe("NA");
  });
  it("one-sided rows are DIFF on every field", () => {
    const [r] = parsePriceCheck({ synced_at: null, blocks: {}, rows: [row({ 2: null })] });
    expect(r.kind).toBe("site_only");
    expect(r.diffs).toBe(7);
  });
  it("summary counts per field and project", () => {
    const rows = parsePriceCheck(demoPriceCheckPayload());
    const s = priceCheckSummary(rows);
    expect(s.apartments).toBe(13);
    expect(s.bitrixOnly).toBe(1);
    expect(s.byField.price.diff).toBeGreaterThanOrEqual(2);
    expect(s.byProject.reduce((a, p) => a + p.apartments, 0)).toBe(13);
  });
});

describe("price check — report key and RPC gates", () => {
  it("is a finance report", () => {
    expect(REPORT_KEYS).toContain("finance_price_check");
    expect(REPORT_MODULE.finance_price_check).toBe("finance");
  });
  it("RPC checks module, report and project scope; no anon", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261218240000_finance_price_check.sql", import.meta.url), "utf8");
    expect(sql).toContain("(select public.has_module('finance')) and (select public.has_report('finance_price_check'))");
    expect(sql).toContain("public.project_allowed(r.project)");
    expect(sql).toContain("revoke all on function public.finance_price_check() from public, anon;");
  });
});
