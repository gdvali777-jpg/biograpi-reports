/// <reference types="vite/client" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRACTED_STAGE_IDS, SHOWN_STAGE_IDS, TRIGGER_STAGE_IDS } from "./contactDeals";

// RP-42: მიგრაცია უკვე გაშვებულია პროდზე ვერსიით 20261215064315 (apply_migration, GD-ის თანხმობით).
const sql = readFileSync(new URL("../../supabase/migrations/20261215064315_contact_deals_report.sql", import.meta.url), "utf8");
const body = sql.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
const lower = body.toLowerCase();

describe("contact_deals_report მიგრაცია", () => {
  it("მხოლოდ კონფიგის სტრიქონი და ერთი RPC — ცხრილის DDL და პროფილის ცვლილება არ არის", () => {
    expect(lower).not.toMatch(/create\s+table|alter\s+table|drop\s+table|create\s+index/);
    expect(lower).not.toMatch(/update\s+public\.profiles|insert\s+into\s+public\.profiles/);
    expect(lower).not.toMatch(/enforce_gdvali_super_admin|handle_new_user/);
    expect(lower.match(/create or replace function/g)).toHaveLength(1);
    expect(body).toContain("insert into public.app_settings (key, value)");
    expect(body).toContain("jsonb_build_array('UC_C7O4PK', '27')");
    expect(body).toContain("on conflict (key) do nothing");
  });

  it("security definer, დაფიქსირებული search_path, stable", () => {
    expect(body).toContain("create or replace function public.contact_deals_report(p_from date default null, p_to date default null)");
    expect(body).toMatch(/returns jsonb\s+language plpgsql\s+stable\s+security definer\s+set search_path = public/);
  });

  it("კარიბჭე: has_module('sales'), რეპორტ-გასაღების შემოწმება არ არის; PII მხოლოდ სახელზე", () => {
    expect(body).toContain("if not (select public.has_module('sales')) then");
    expect(body).toContain("errcode = '42501'");
    expect(lower).not.toContain("has_report");
    expect(body).toContain("v_pii := (select public.can_view_pii());");
    expect(body).toContain("'contact_name', case when v_pii then n.contact_name else null end");
    expect(body).toContain("(v_all or public.project_allowed(d.project_raw))");
  });

  it("სახელით შედარება არ არის; ტრიგერები კონფიგიდან", () => {
    expect(lower).not.toMatch(/regexp|~\*|\bilike\b|\blike\b/);
    expect(body).toContain("from public.app_settings");
    expect(body).toContain("'trigger_stage_ids'");
  });

  it("მილსადენი 0 და ეტაპების სიები TS-ის მუდმივების ტოლია", () => {
    expect(body).toContain("d.category_id = 0");
    for (const id of TRIGGER_STAGE_IDS) expect(body).toContain("'" + id + "'");
    const shown = body.match(/s\.id in \(([^)]*)\)/g)?.find((m) => m.includes("'NEW'"));
    expect(shown).toBeTruthy();
    for (const id of SHOWN_STAGE_IDS) expect(shown).toContain("'" + id + "'");
    const contracted = body.match(/bool_or\(d\.stage_id in \(([^)]*)\)\)/);
    expect(contracted?.[1].split(",").map((s) => s.trim().replace(/'/g, ""))).toEqual([...CONTRACTED_STAGE_IDS]);
  });

  it("აკრძალული ველები გამოსავალში არ არის", () => {
    for (const key of ["'title'", "'comments'", "'personal_id'", "'phone'", "'email'", "'raw'"]) expect(body).not.toContain(key);
  });

  it("anon / PUBLIC-ს execute არ აქვს; authenticated და service_role-ს აქვს", () => {
    expect(body).toContain("revoke all on function public.contact_deals_report(date, date) from public, anon;");
    expect(body).toContain("grant execute on function public.contact_deals_report(date, date) to authenticated, service_role;");
    expect(body).not.toMatch(/grant[^;]*to\s+anon/i);
  });

  it("3000-იანი ზღვარი და meta.truncated", () => {
    expect(body).toContain("v_cap constant integer := 3000;");
    expect(body).toContain("'truncated', (select count(*) from crows) > v_cap");
    expect(body).toContain("limit v_cap");
  });
});
