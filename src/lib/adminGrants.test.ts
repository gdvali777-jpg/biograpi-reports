import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dayFromUntil, parseTemplates, templateDraft, untilFromDay, untilLabel } from "./adminGrants";
import { canExport, canViewPii, grantLive, parseGrantUntil, protectedSuperAdminUpdateNarrows } from "./domain";

const mig = readFileSync("supabase/migrations/20261219160000_admin_part2.sql", "utf8");
const now = Date.parse("2026-12-19T10:00:00Z");

describe("დროებითი უფლება", () => {
  it("ends at the end of the chosen Tbilisi day", () => {
    expect(untilFromDay("2026-12-26")).toBe("2026-12-26T19:59:59.000Z");
    expect(dayFromUntil("2026-12-26T19:59:59.000Z")).toBe("2026-12-26");
    expect(untilLabel("2026-12-26T19:59:59.000Z")).toBe("26.12.2026-მდე");
    expect(untilFromDay("")).toBeNull();
  });
  it("an expired grant no longer gives export or personal data", () => {
    const base = { email: "v@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: [], project_scope: [] };
    expect(canExport({ ...base, can_export: true, can_export_until: "2026-01-01T00:00:00Z" })).toBe(false);
    expect(canExport({ ...base, can_export: true, can_export_until: "2099-01-01T00:00:00Z" })).toBe(true);
    expect(canViewPii({ ...base, can_view_pii: true, can_view_pii_until: null })).toBe(true);
    expect(grantLive("2026-12-19T09:00:00Z", now)).toBe(false);
  });
  it("validates the end date", () => {
    expect(parseGrantUntil(null, now)).toEqual({ ok: true, value: null });
    expect(parseGrantUntil("2026-12-18T00:00:00Z", now).ok).toBe(false);
    expect(parseGrantUntil("2028-01-01T00:00:00Z", now).ok).toBe(false);
    expect(parseGrantUntil("bad", now).ok).toBe(false);
    expect(parseGrantUntil("2026-12-26T19:59:59Z", now)).toEqual({ ok: true, value: "2026-12-26T19:59:59.000Z" });
  });
  it("a protected super admin cannot be given an end date", () => {
    expect(protectedSuperAdminUpdateNarrows({ can_export_until: "2099-01-01T00:00:00Z" })).toBe(true);
    expect(protectedSuperAdminUpdateNarrows({ can_export_until: null })).toBe(false);
  });
});

describe("როლის შაბლონები", () => {
  it("cleans the name and refuses super admin", () => {
    const v = { role: "viewer" as const, modules: ["sales", "bogus"], reports: ["overview"], project_scope: ["hisni"], can_export: true, can_view_pii: false };
    expect(templateDraft("  გაყიდვების   მენეჯერი ", v)).toMatchObject({ name: "გაყიდვების მენეჯერი", modules: ["sales"], project_scope: ["HISNI"] });
    expect(templateDraft("", v)).toEqual({ error: "შაბლონის სახელი ცარიელია" });
    expect(templateDraft("x", { ...v, role: "super_admin" })).toHaveProperty("error");
  });
  it("drops unknown rows from the server", () => {
    expect(parseTemplates([{ id: 1, name: "A", role: "viewer", modules: ["sales"] }, { id: 2, name: "B", role: "admin" }, null])).toHaveLength(1);
  });
});

describe("migration 20261219160000", () => {
  it("can_view_pii() checks the end date itself", () => {
    expect(mig).toContain("(p.can_view_pii and (p.can_view_pii_until is null or p.can_view_pii_until > now()))");
  });
  it("expires grants and 7-day invites every 15 minutes, never the protected accounts", () => {
    expect(mig).toContain("cron.schedule('admin-expiry', '*/15 * * * *'");
    expect(mig).toContain("interval '7 days'");
    expect(mig).toContain("not in ('g.dvali@biograpi.ge', 'dvaligaga@gmail.com')");
    expect(mig).toContain("timestamptz '2026-12-19 09:00:00+00'");
    expect(mig).toContain("revoke all on function public.admin_expiry_run() from public, anon, authenticated;");
  });
  it("logs the automatic changes under their own names", () => {
    expect(mig).toContain("set_config('app.audit_action', 'grant_expired', true)");
    expect(mig).toContain("set_config('app.audit_action', 'invite_expired', true)");
  });
  it("templates are admin only", () => {
    expect(mig).toContain("alter table public.role_templates enable row level security;");
    expect(mig).toMatch(/role_templates_admin_select[\s\S]*using \(\(select public\.is_admin\(\)\)\)/);
    expect(mig).not.toMatch(/grant [^;]*update[^;]*role_templates/);
  });
});
