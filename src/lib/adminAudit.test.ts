import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { auditChange, auditCsvRows } from "./adminAudit";

describe("admin audit", () => {
  it("describes a change in plain words", () => {
    expect(auditChange({ before: { role: "viewer", can_export: false }, after: { role: "executive", can_export: true } }))
      .toBe("როლი: დამკვირვებელი → აღმასრულებელი; ექსპორტი: არა → კი");
  });
  it("shows added and removed reports", () => {
    expect(auditChange({ before: { reports: ["overview"] }, after: { reports: ["overview", "sales_report"] } })).toContain("+ გაყიდვების რეპორტი");
  });
  it("exports a header and one row per entry", () => {
    const rows = auditCsvRows([{ id: 1, at: "2026-12-19T08:00:00Z", actor_email: "a@b.ge", action: "deactivate", target_email: "c@d.ge", before: { active: true }, after: { active: false } }]);
    expect(rows).toHaveLength(2);
    expect(rows[1][2]).toBe("გათიშვა");
  });
  const mig = readFileSync("supabase/migrations/20261219150000_admin_audit.sql", "utf8");
  it("makes the log append-only and admin-only", () => {
    expect(mig).toContain("before update or delete on public.admin_audit");
    expect(mig).toContain("revoke all on table public.admin_audit from anon, authenticated;");
    expect(mig).toMatch(/admin_audit_list[\s\S]*public\.is_admin\(\)/);
  });
});
