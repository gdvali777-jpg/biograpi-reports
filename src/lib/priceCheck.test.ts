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
