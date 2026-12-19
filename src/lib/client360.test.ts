import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_C360_FILTERS, NOT_SET, filterDeals, groupClients, leadBand, parseClient360, priceBand, sliceBy, summarize,
  type Client360Payload,
} from "./client360";
import { REPORT_KEYS, REPORT_MODULE, canSeeReport } from "./domain";

const row = (deal: number, contact: number | null, o: Partial<Record<number, unknown>> = {}): unknown[] => {
  const r: unknown[] = [deal, contact, contact ? `კლიენტი ${contact}` : null, null, null, "WON", "დასრულება", "SAKENI", "რიწა", "1", "5", "104",
    "2 საძინებელი", 60, 1500, 90000, "2026-01-10", "2026-02-09", "მენეჯერი 1", "WEB", "ვებგვერდი", null, "Google",
    "google", "cpc", "brand", null, null, null, null, null, 45000, "2026-02-10", 2];
  for (const [i, v] of Object.entries(o)) r[Number(i)] = v;
  return r;
};

const payload: Client360Payload = {
  pii: true,
  synced_at: null,
  payments_synced_at: null,
  rows: [
    row(1, 10),
    row(2, 10, { 5: "UC_TDFF5K", 6: null, 7: "HISNI", 15: 150000, 17: "2026-05-01", 31: 0 }),
    row(3, 20, { 17: null, 15: 40000 }),
    row(4, null, { 19: "15", 20: "ბროკერი", 15: 260000, 16: "2025-06-01", 17: "2026-03-01" }),
  ],
};

describe("Client 360 View", () => {
  const deals = parseClient360(payload);

  it("parses rows; stage name falls back to the 4 sale stages; lead time in days", () => {
    expect(deals[0]).toMatchObject({ dealId: 1, clientKey: "c10", project: "SAKENI", price: 90000, paid: 45000, leadDays: 30, stage: "დასრულება" });
    expect(deals[1].stage).toBe("გადასამოწმებელი ხელშეკრულება");
    expect(deals[2].leadDays).toBeNull();
    expect(deals[3].clientKey).toBe("d4");
  });

  it("period uses the contract date; deals without one only when no period is set", () => {
    expect(filterDeals(deals, DEFAULT_C360_FILTERS).map((d) => d.dealId)).toEqual([1, 2, 3, 4]);
    expect(filterDeals(deals, { ...DEFAULT_C360_FILTERS, withoutContract: false }).map((d) => d.dealId)).toEqual([1, 2, 4]);
    expect(filterDeals(deals, { ...DEFAULT_C360_FILTERS, from: "2026-02-01", to: "2026-03-31" }).map((d) => d.dealId)).toEqual([1, 4]);
    expect(filterDeals(deals, { ...DEFAULT_C360_FILTERS, search: "კლიენტი 20" }).map((d) => d.dealId)).toEqual([3]);
  });

  it("groups by contact and counts repeat clients", () => {
    const clients = groupClients(deals);
    const c10 = clients.find((c) => c.key === "c10")!;
    expect(c10.deals.map((d) => d.dealId)).toEqual([1, 2]);
    expect(c10.value).toBe(240000);
    expect(c10.projects).toEqual(["SAKENI", "HISNI"]);
    const s = summarize(deals);
    expect(s).toMatchObject({ clients: 3, deals: 4, value: 540000, repeatClients: 1, repeatDeals: 2, withoutContract: 1 });
  });

  it("slices: distinct clients, value share, ordered bands", () => {
    const byProject = sliceBy(deals, "project");
    expect(byProject[0]).toMatchObject({ label: "SAKENI", clients: 3, deals: 3, value: 390000 });
    const type = sliceBy(deals, "clientType");
    expect(type.find((r) => r.label.startsWith("განმეორებითი"))?.deals).toBe(2);
    expect(sliceBy(deals, "priceBand").map((r) => r.label)).toEqual(["< 50 000 $", "50–100 ათასი $", "150–250 ათასი $", "≥ 250 000 $"]);
    const months = sliceBy(deals, "month");
    expect(months[months.length - 1].label).toBe(NOT_SET);
    expect(priceBand(0)).toBe(NOT_SET);
    expect(leadBand(7)).toBe("≤ 7 დღე");
  });

  it("report key is a marketing report and needs the marketing module", () => {
    expect(REPORT_KEYS).toContain("marketing_client360");
    expect(REPORT_MODULE.marketing_client360).toBe("marketing");
    expect(canSeeReport({ role: "viewer", modules: ["sales"], reports: ["marketing_client360"] } as any, "marketing_client360")).toBe(false);
  });

  it("migration: gated, sale stages only, PII behind can_view_pii, additive", () => {
    const sql = readFileSync("supabase/migrations/20261219010000_marketing_client360.sql", "utf8");
    expect(sql).toContain("has_report('marketing_client360')");
    expect(sql).toContain("('UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON')");
    expect(sql).toContain("d.category_id = 0");
    expect(sql).toMatch(/case when v_pii then coalesce\(nullif\(btrim\(c\.name\)/);
    expect(sql).not.toMatch(/\b(drop|delete|update|insert|alter)\b/i);
    expect(readFileSync("supabase/rollback/20261219010000_rollback.sql", "utf8")).toContain("drop function if exists public.marketing_client360()");
  });
});
