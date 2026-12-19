import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const mig = readFileSync("supabase/migrations/20261219130000_crm_quality_cache.sql", "utf8");
const orig = readFileSync("supabase/migrations/20261219090000_itcrm_crm_quality.sql", "utf8");

describe("CRM quality default view cache", () => {
  it("keeps the same access checks in the public function", () => {
    const wrapper = mig.slice(mig.indexOf("create or replace function public.crm_quality_report("));
    expect(wrapper).toContain("public.has_module('itcrm')");
    expect(wrapper).toContain("public.sees_all_projects()");
  });
  it("closes the unchecked core function and the cache table to app users", () => {
    expect(mig).toContain("revoke all on function public.crm_quality_report_core(text, int, int, int, date, date) from public, anon, authenticated;");
    expect(mig).toContain("revoke all on table public.crm_quality_cache from anon, authenticated;");
  });
  it("computes exactly as before (core body = old body without the checks)", () => {
    const tail = (s: string) => s.slice(s.indexOf("with\n  deals_f as"), s.indexOf("return v_out;"));
    const core = mig.slice(mig.indexOf("function public.crm_quality_report_core("));
    expect(tail(core)).toBe(tail(orig.slice(orig.indexOf("create or replace function public.crm_quality_report("))));
  });
  it("serves the cache only with no filters and only for the latest read", () => {
    expect(mig).toContain("s.value->>'done_at' = c.done_at");
    expect(mig).toMatch(/p_project is null and p_manager is null and p_year is null and p_month is null and p_from is null and p_to is null/);
  });
});
