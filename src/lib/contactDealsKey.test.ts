import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canSeeReport, defaultGrants, REPORT_KEYS, REPORT_LABEL, REPORT_MODULE } from "./domain";

// GD 15.12.2026: „კონტაქტის გარიგებები“ საკუთარი რეპორტ-გასაღებით.
describe("contact_deals report key", () => {
  it("გაყიდვების მოდულის რეპორტია", () => {
    expect(REPORT_KEYS).toContain("contact_deals");
    expect(REPORT_MODULE.contact_deals).toBe("sales");
    expect(REPORT_LABEL.contact_deals).toBe("კონტაქტის გარიგებები");
  });

  it("დეპარტამენტის ხელმძღვანელს ნაგულისხმევად აქვს, ვიუერს არა", () => {
    expect(defaultGrants("department_head").reports).toContain("contact_deals");
    expect(defaultGrants("viewer").reports).not.toContain("contact_deals");
  });

  it("ჩანართს მხოლოდ გასაღების მქონე ხედავს", () => {
    const base = { role: "department_head", active: true, modules: ["sales"] };
    expect(canSeeReport({ ...base, reports: ["overview", "contact_deals"] } as any, "contact_deals")).toBe(true);
    expect(canSeeReport({ ...base, reports: ["overview"] } as any, "contact_deals")).toBe(false);
  });

  it("მიგრაცია არსებულ გაყიდვების მომხმარებლებს წვდომას უნარჩუნებს და RPC-ს has_report-ით კეტავს", () => {
    const sql = readFileSync("supabase/migrations/20261215220100_contact_deals_report_key.sql", "utf8");
    expect(sql).toContain("array_append(reports, 'contact_deals')");
    expect(sql).toContain("(select public.has_report(''contact_deals''))");
  });
});
