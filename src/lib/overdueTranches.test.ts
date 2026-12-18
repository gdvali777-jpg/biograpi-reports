import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { byResponsible, daysBetween, objectLabel, overdueSummary, parseOverdue } from "./overdueTranches";
import { FIRST_TRANCHE_PLAN_TYPES, paymentsWindowFilter, trancheRow } from "../../supabase/functions/_shared/payments";
import { REPORT_KEYS, REPORT_MODULE } from "./domain";

// PDF 14.12.2026-ის სამი სტრიქონი
const payload = {
  as_of: "2026-12-14",
  synced_at: null,
  rows: [
    [87855, "SAKENI", null, "458", "კლიენტი ა", "მენეჯერი 2", "2026-11-20", 770, 0, null],
    [82390, "SAKENI", "რიწა", "104", "კლიენტი ბ", "მენეჯერი 1", "2026-10-30", 129295, 16198.77, "2026-10-28"],
    [92110, "HISNI, ALL PROJECT", "თლია", "225", null, "მენეჯერი 3", "2026-11-09", 2168.37, 2000.69, "2026-11-09"],
  ],
};

describe("ვადაგადაცილებული პირველი ტრანშები", () => {
  it("days, debt and status like the PDF; sorted by days overdue", () => {
    const rows = parseOverdue(payload);
    expect(rows.map((r) => [r.dealId, r.days, r.debt, r.status])).toEqual([
      [82390, 45, 113096.23, "partial"],
      [92110, 35, 167.68, "partial"],
      [87855, 24, 770, "unpaid"],
    ]);
    expect(rows[0].object).toBe("SAKENI რიწა 104");
    expect(rows[1].object).toBe("HISNI თლია 225");
    expect(rows[2].object).toBe("SAKENI 458");
    expect(rows[1].client).toBeNull();
  });

  it("summary and by responsible", () => {
    const rows = parseOverdue(payload);
    expect(overdueSummary(rows)).toEqual({
      deals: 3, payable: 132233.37, paid: 18199.46, debt: 114033.91,
      unpaid: { deals: 1, debt: 770 }, partial: { deals: 2, debt: 113263.91 },
    });
    const people = byResponsible(rows);
    expect(people[0]).toMatchObject({ name: "მენეჯერი 1", deals: 1, debt: 113096.23 });
    expect(people[0].share).toBeCloseTo(113096.23 / 114033.91);
  });

  it("helpers", () => {
    expect(daysBetween("2026-10-30", "2026-12-14")).toBe(45);
    expect(objectLabel(null, null, null)).toBe("—");
    expect(objectLabel("Chantani", "დარაია", "161")).toBe("CHANTAN დარაია 161");
  });

  it("list 18 mapping: money currency, deal link fallback, plan type", () => {
    const r = trancheRow({ ID: "264435", PROPERTY_125: { a: "23/06/2027" }, PROPERTY_122: { b: "95228" }, PROPERTY_132: { c: "2750|USD" }, PROPERTY_124: { d: "2750" }, PROPERTY_128: { e: "2" } }, "2026-12-18T00:00:00Z");
    expect(r).toEqual({ id: 264435, deal_id: 95228, due_date: "2027-06-23", amount: 2750, currency: "USD", plan_type: "2", synced_at: "2026-12-18T00:00:00Z" });
    const g = trancheRow({ ID: "1", PROPERTY_127: { a: "777" }, PROPERTY_124: { b: "100.5" }, PROPERTY_128: { c: "პირველადი შენატანი" } }, "x");
    expect(g).toMatchObject({ deal_id: 777, amount: 100.5, currency: null, due_date: null });
    expect(FIRST_TRANCHE_PLAN_TYPES).toContain("რესტრუქტურიზაცია");
    expect(paymentsWindowFilter(2025, 2026)).toEqual({ ">=PROPERTY_133": "01/01/2025", "<=PROPERTY_133": "31/12/2026" });
  });

  it("report key in finance; migration gated, PII-safe, rollback present", () => {
    expect(REPORT_KEYS).toContain("finance_overdue_tranches");
    expect(REPORT_MODULE.finance_overdue_tranches).toBe("finance");
    const sql = readFileSync(new URL("../../supabase/migrations/20261218200000_finance_overdue_tranches.sql", import.meta.url), "utf8");
    const body = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(body).toContain("(select public.has_module('finance')) and (select public.has_report('finance_overdue_tranches'))");
    expect(body).toContain("case when v_pii then r.contact_name end");
    expect(body).toContain("public.project_allowed(d.project_raw)");
    expect(body).toContain("revoke all on table public.bx_tranches from anon, authenticated;");
    expect(body).toContain("d.stage_id in ('UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON')");
    expect(body).not.toMatch(/personal_id/);
    const rb = readFileSync(new URL("../../supabase/rollback/20261218200000_rollback.sql", import.meta.url), "utf8");
    expect(rb).toContain("drop table if exists public.bx_tranches;");
  });
});
