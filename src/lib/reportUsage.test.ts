import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseUsage, usageLabel, usagePath } from "./reportUsage";

describe("report usage", () => {
  it("keeps only module and tab, never ids or filters", () => {
    expect(usagePath("/sales/funnel")).toBe("/sales/funnel");
    expect(usagePath("/sales/deals/12345?x=1")).toBe("/sales/deals");
    expect(usagePath("/")).toBe("/home");
  });
  it("does not count admin pages or unknown paths", () => {
    expect(usagePath("/admin/users")).toBeNull();
    expect(usagePath("/whatever")).toBeNull();
  });
  it("labels paths in Georgian", () => {
    expect(usageLabel("/sales/cold_leads")).toBe("გაყიდვები · Cold Leads");
    expect(usageLabel("/finance")).toBe("ფინანსები");
  });
  it("parses an empty payload", () => {
    expect(parseUsage(null)).toEqual({ days: 30, since: null, by_path: [], by_user: [] });
  });
  const mig = readFileSync("supabase/migrations/20261219140000_report_usage.sql", "utf8");
  it("lets nobody read or change the log from the app; only admins see the summary", () => {
    expect(mig).toContain("revoke all on table public.report_views from anon, authenticated;");
    expect(mig).toMatch(/report_usage[\s\S]*public\.is_admin\(\)/);
  });
});
