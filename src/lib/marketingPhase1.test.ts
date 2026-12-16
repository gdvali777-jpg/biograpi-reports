import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  REPORT_KEYS,
  REPORT_LABEL,
  REPORT_MODULE,
  canSeeReport,
  defaultGrants,
  effectiveAccess,
} from "./domain";

const sql = readFileSync(new URL("../../supabase/migrations/20261213180000_marketing_phase1_schema_attribution.sql", import.meta.url), "utf8");

describe("marketing_analytics უფლება", () => {
  it("მეათე რეპორტია და მარკეტინგის მოდულზე ზის", () => {
    expect(REPORT_KEYS).toHaveLength(12);
    expect(REPORT_KEYS).toContain("marketing_analytics");
    expect(REPORT_MODULE.marketing_analytics).toBe("marketing");
    expect(REPORT_LABEL.marketing_analytics).toBe("მარკეტინგის ანალიტიკა");
  });

  it("სუპერ ადმინს, ადმინს და აღმასრულებელს აქვს; გაყიდვების როლებს — არა", () => {
    expect(defaultGrants("super_admin").reports).toContain("marketing_analytics");
    expect(defaultGrants("super_admin").modules).toContain("marketing");
    expect(defaultGrants("executive").reports).toContain("marketing_analytics");
    expect(defaultGrants("executive").modules).toContain("marketing");
    expect(defaultGrants("department_head").reports).not.toContain("marketing_analytics");
    expect(defaultGrants("department_head").modules).toEqual(["sales"]);
    expect(defaultGrants("viewer").reports).not.toContain("marketing_analytics");
    expect(defaultGrants("viewer").modules).toEqual(["sales"]);
    expect(effectiveAccess({ email: "admin@biograpi.ge", role: "admin", active: true, reports: [] })?.reports).toContain("marketing_analytics");
  });

  it("მარკეტინგის მოდულის გარეშე რეპორტი არ ჩანს", () => {
    const withModule = { email: "m@biograpi.ge", role: "viewer", active: true, modules: ["marketing"], reports: ["marketing_analytics"] };
    const salesOnly = { email: "s@biograpi.ge", role: "department_head", active: true, modules: ["sales"], reports: ["marketing_analytics"] };
    expect(canSeeReport(withModule, "marketing_analytics")).toBe(true);
    expect(canSeeReport(salesOnly, "marketing_analytics")).toBe(false);
    expect(canSeeReport({ email: "g.dvali@biograpi.ge", role: "viewer", active: false, reports: [] }, "marketing_analytics")).toBe(true);
    expect(canSeeReport({ ...withModule, reports: ["digital_sales"] }, "digital_sales")).toBe(true);
    expect(canSeeReport({ ...salesOnly, reports: ["digital_sales"] }, "digital_sales")).toBe(false);
  });
});

describe("marketing phase 1 მიგრაცია", () => {
  it("მოდულს რთავს და gdvali-ს 5 მოდულსა და 10 რეპორტს უნარჩუნებს", () => {
    expect(sql).toContain("update public.modules");
    expect(sql).toContain("set enabled = true");
    expect(sql).toContain("where key = 'marketing'");
    expect(sql).toContain("enforce_gdvali_super_admin");
    expect(sql).toContain("profiles_protect_gdvali");
    expect(sql).toContain("'sales','marketing','finance','operations','admin'");
    expect(sql).toContain("'marketing_analytics'");
    expect(sql).toContain("array_append(coalesce(reports, '{}'), 'marketing_analytics')");
    expect(sql).toContain("role in ('super_admin', 'admin')");
    expect(sql).toContain("not ('marketing_analytics' = any (coalesce(reports, '{}')))");
    expect(sql).not.toContain("create index concurrently");
    expect(sql).not.toContain("commit;");
  });

  it("სამ ცხრილს, RLS-ს და service_role ჩაწერას აწესებს", () => {
    expect(sql).toContain("create table if not exists public.marketing_spend_daily");
    expect(sql).toContain("primary key (day, platform, account_id, campaign_id, adset_id, ad_id)");
    expect(sql).toContain("where campaign_id <> ''");
    expect(sql).toContain("create table if not exists public.communiq_calls_daily");
    expect(sql).toContain("primary key (day, queue, direction)");
    expect(sql).toContain("'ქოლცენტრი'");
    expect(sql).toContain("create table if not exists public.marketing_external_factors");
    expect(sql).toContain("primary key (period_start, period_grain, factor_key, dimension)");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on table public.marketing_spend_daily from public, anon");
    expect(sql).toContain("revoke all on table public.communiq_calls_daily from public, anon");
    expect(sql).toContain("revoke all on table public.marketing_external_factors from public, anon, authenticated");
    expect(sql).toContain("grant select on table public.marketing_spend_daily to authenticated");
    expect(sql).toContain("grant select, insert, update on table public.marketing_external_factors to authenticated");
    expect(sql).not.toContain("grant delete on table public.marketing_external_factors");
    expect(sql).not.toContain("grant all on table public.marketing_external_factors to authenticated");
    expect(sql).toContain("has_module('marketing')");
    expect(sql).toContain("has_report('marketing_analytics')");
    expect(sql).toContain("public.is_admin()");
    expect(sql).toContain("public.project_allowed(project)");
    expect(sql).toContain("grant all on table public.marketing_spend_daily to service_role");
    expect(sql).toContain("grant all on table public.communiq_calls_daily to service_role");
  });

  it("ატრიბუციის RPC Pipeline 0-ზეა, PII-ს არ აბრუნებს და პრიორიტეტს იცავს", () => {
    expect(sql).toContain("drop function if exists public.marketing_deal_attribution(date, date)");
    expect(sql).toContain("p_from date default null");
    expect(sql).toContain("p_to date default null");
    expect(sql).toContain("p_date_mode text default 'created'");
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public");
    expect(sql).toContain("raise exception 'წვდომა აკრძალულია' using errcode = '42501'");
    expect(sql).toContain("p_date_mode is null or p_date_mode not in ('created', 'contract')");
    expect(sql).toContain("using errcode = '22023'");
    expect(sql).toContain("d.category_id = 0");
    expect(sql).toContain("public.sees_all_projects() or public.project_allowed(d.project_raw)");
    expect(sql).toContain("(d.date_create at time zone 'Asia/Tbilisi')::date >= p_from");
    expect(sql).toContain("(d.date_create at time zone 'Asia/Tbilisi')::date <= p_to");
    expect(sql).toContain("d.contract_date is not null");
    expect(sql).toContain("d.contract_date >= p_from");
    expect(sql).toContain("d.contract_date <= p_to");
    expect(sql).toContain("order by m.id asc");
    expect(sql).toContain("UF_CRM_1785410070026");
    expect(sql).toContain("UF_CRM_1785410157982");
    expect(sql).toContain("UF_CRM_1795443660");
    expect(sql).toContain("UF_CRM_1795443713");
    expect(sql).toContain("'UC_JZUOYF', 'UC_TDFF5K', 'UC_41XZPE', 'WON'");
    expect(sql).toContain("'UC_5MVO1H', 'UC_CJOUU6', 'UC_VBOXJO'");
    expect(sql).toContain("d.booked_at is not null");
    expect(sql).toContain("from public.deal_stage_history h");
    expect(sql).toContain("is_currently_booked boolean");
    expect(sql).toContain("booked_at timestamptz");
    expect(sql).toContain("revoke all on function public.marketing_deal_attribution(date, date, text) from public, anon");
    expect(sql).toContain("grant execute on function public.marketing_deal_attribution(date, date, text) to authenticated");
    const fn = sql.slice(sql.indexOf("function public.marketing_deal_attribution"));
    const returns = fn.slice(fn.indexOf("returns table ("), fn.indexOf("language plpgsql"));
    for (const hidden of ["contact_name", "personal_id", "comments", "email", "phone"]) {
      expect(returns).not.toContain(hidden);
    }
    expect(returns).not.toMatch(/\braw\b/);
  });
});
