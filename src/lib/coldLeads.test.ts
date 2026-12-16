/// <reference types="vite/client" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canSeeReport, contactRow, bitrixWorkValues, REPORT_KEYS, REPORT_LABEL, REPORT_MODULE, defaultGrants } from "./domain";
import { excelWorkbookXml } from "./format";
import { coldContactLabel, coldLeadsCsv, parseColdLeadsReport, COLD_LEADS_HEADERS } from "./coldLeads";

const sql = readFileSync(new URL("../../supabase/migrations/20261216090000_cold_leads_report.sql", import.meta.url), "utf8");
const body = sql.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
const lower = body.toLowerCase();
const rollback = readFileSync(new URL("../../supabase/rollback/20261216090000_rollback.sql", import.meta.url), "utf8");

describe("Cold Leads რეპორტ-გასაღები", () => {
  it("cold_leads გაყიდვების მოდულშია, საკუთარი სახელით", () => {
    expect(REPORT_KEYS).toContain("cold_leads");
    expect(REPORT_MODULE.cold_leads).toBe("sales");
    expect(REPORT_LABEL.cold_leads).toBe("Cold Leads");
  });
  it("გასაღების გარეშე ჩანართი არ ჩანს; ადმინს ჩანს", () => {
    expect(canSeeReport({ role: "viewer", active: true, modules: ["sales"], reports: ["deals"] }, "cold_leads")).toBe(false);
    expect(canSeeReport({ role: "viewer", active: true, modules: ["sales"], reports: ["cold_leads"] }, "cold_leads")).toBe(true);
    expect(canSeeReport({ role: "admin", active: true }, "cold_leads")).toBe(true);
    expect(defaultGrants("department_head").reports).not.toContain("cold_leads");
  });
});

describe("კონტაქტის WORK ველები", () => {
  it("მხოლოდ WORK ტიპი, უნიკალური, ', '-ით", () => {
    expect(bitrixWorkValues([{ VALUE: "+995 555 1", VALUE_TYPE: "WORK" }, { VALUE: "+995 599 2", VALUE_TYPE: "MOBILE" }, { VALUE: "+995 555 1", VALUE_TYPE: "work" }])).toBe("+995 555 1");
    expect(bitrixWorkValues([{ VALUE: "a@x.ge", VALUE_TYPE: "HOME" }])).toBeNull();
    expect(bitrixWorkValues(undefined)).toBeNull();
  });
  it("contactRow აწყობს bx_contacts-ის სტრიქონს", () => {
    const r = contactRow({ ID: "77", NAME: "ნინო", LAST_NAME: "ბერიძე", PHONE: [{ VALUE: "555", VALUE_TYPE: "WORK" }], EMAIL: [{ VALUE: "n@x.ge", VALUE_TYPE: "WORK" }, { VALUE: "m@x.ge", VALUE_TYPE: "WORK" }] });
    expect(r).toMatchObject({ id: 77, name: "ნინო ბერიძე", work_phone: "555", work_email: "n@x.ge, m@x.ge" });
    expect(contactRow({ ID: "1" }).name).toBeNull();
  });
});

describe("Cold Leads კლიენტი", () => {
  const report = parseColdLeadsReport({
    meta: { can_view_pii: false, since: "2023-01-01", total: 1, total_base: 3, projects: ["HISNI"], stages: [{ id: "NEW", name: "ახალი", count: 2 }] },
    rows: [{ deal_id: 5, title: "T", contact_id: 9, contact_name: null, project: "HISNI", work_phone: null, stage_id: "NEW", stage: null }],
  });
  it("parse: ცარიელი ეტაპის სახელი → stage_id", () => {
    expect(report.rows[0].stage).toBe("NEW");
    expect(report.meta.total_base).toBe(3);
  });
  it("PII-ის გარეშე: კონტაქტი #ID, ტელეფონი/ელფოსტა ცარიელი CSV-შიც", () => {
    expect(coldContactLabel(report.rows[0], false)).toBe("კონტაქტი #9");
    const csv = coldLeadsCsv([{ ...report.rows[0], work_phone: "555", work_email: "a@b" }], false);
    expect(csv[0]).toEqual(COLD_LEADS_HEADERS);
    expect(csv[1][7]).toBeNull();
    expect(csv[1][8]).toBeNull();
  });
});

describe("Cold Leads Excel", () => {
  const row = parseColdLeadsReport({ rows: [{ deal_id: 7, title: "T", contact_id: 3, contact_name: "ნინო", work_phone: "0599 11", work_email: "n@x.ge", stage: "ახალი" }] }).rows[0];
  it("PII-ით: ტელეფონი ტექსტად რჩება (წამყვანი 0 არ იკარგება)", () => {
    const xml = excelWorkbookXml(coldLeadsCsv([row], true), "Cold Leads");
    expect(xml).toContain('<Data ss:Type="String">0599 11</Data>');
    expect(xml).toContain("ნინო");
  });
  it("PII-ის გარეშე Excel-შიც არ ჩანს სახელი, ტელეფონი, ელფოსტა", () => {
    const xml = excelWorkbookXml(coldLeadsCsv([{ ...row, contact_name: null }], false), "Cold Leads");
    expect(xml).not.toContain("0599 11");
    expect(xml).not.toContain("n@x.ge");
    expect(xml).toContain("კონტაქტი #3");
  });
});

describe("20261216090000 მიგრაცია", () => {
  it("მხოლოდ დამატება: ახალი ცხრილი, კონფიგი, ორი ფუნქცია; პროფილს არ ეხება", () => {
    expect(lower).not.toMatch(/update\s+public\.profiles|insert\s+into\s+public\.profiles|drop\s+/);
    expect(lower.match(/create or replace function/g)).toHaveLength(2);
    expect(lower).toContain("create table if not exists public.bx_contacts");
    expect(lower).toContain("alter table public.bx_contacts enable row level security");
    expect(lower).toContain("revoke all on table public.bx_contacts from anon, authenticated");
    expect(body).toContain("on conflict (key) do nothing");
  });
  it("კარიბჭე: sales + has_report('cold_leads'), security definer; anon-ს არ აქვს", () => {
    expect(body).toContain("if not ((select public.has_module('sales')) and (select public.has_report('cold_leads'))) then");
    expect(body).toMatch(/returns jsonb\s+language plpgsql\s+stable\s+security definer\s+set search_path = public/);
    expect(body).toContain("revoke all on function public.cold_leads_report(integer, integer, text, text, text) from public, anon;");
  });
  it("PII: სახელი, ტელეფონი, ელფოსტა მხოლოდ v_pii-ით, ძებნაც", () => {
    expect(body).toContain("'work_phone', case when v_pii then p.work_phone end");
    expect(body).toContain("'work_email', case when v_pii then p.work_email end");
    expect(body).toMatch(/'contact_name', case when v_pii then/);
    expect(body).toMatch(/or \(v_pii and \(/);
  });
  it("2023 წლიდან, თბილისის დროით, pipeline 0, პროექტის სკოპით", () => {
    expect(body).toContain("d.category_id = 0");
    expect(body).toContain("v_from := (v_since::timestamp at time zone 'Asia/Tbilisi');");
    expect(body).toContain("(v_all or public.project_allowed(d.project_raw))");
  });
  it("rollback შლის ყველაფერს, რაც მიგრაციამ დაამატა", () => {
    expect(rollback).toContain("drop function if exists public.cold_leads_report(integer, integer, text, text, text);");
    expect(rollback).toContain("drop table if exists public.bx_contacts;");
    expect(rollback).toContain("delete from public.app_settings where key = 'cold_leads';");
  });
});
