import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APARTMENT_CHECK_REPORT_KEY, EMPTY_APT_FILTERS, aptRowsForExport, demoAptPayload, filterAptRows, parseAptPayload } from "./apartmentCheck";
import { REPORT_KEYS, REPORT_LABEL, REPORT_MODULE } from "./domain";
import { usageLabel } from "./reportUsage";

const sql = readFileSync(new URL("../../supabase/migrations/20261219170000_itcrm_apartment_check.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../../supabase/rollback/20261219170000_rollback.sql", import.meta.url), "utf8");

describe("apartment_check უფლება", () => {
  it("IT & CRM მოდულის რეპორტია", () => {
    expect(REPORT_KEYS).toContain(APARTMENT_CHECK_REPORT_KEY);
    expect(REPORT_MODULE.apartment_check).toBe("itcrm");
    expect(REPORT_LABEL.apartment_check).toBe("ბინები: Bitrix24 ↔ საიტი");
    expect(usageLabel("/itcrm/apts")).toBe("IT & CRM · ბინები: Bitrix24 ↔ საიტი");
  });
});

describe("მიგრაცია", () => {
  it("RPC ამოწმებს მოდულს, რეპორტის გასაღებს და პროექტებს; anon-ს არ ეძლევა", () => {
    expect(sql).toContain("public.has_module('itcrm')");
    expect(sql).toContain("public.has_report('apartment_check')");
    expect(sql).toContain("public.project_allowed(b.project)");
    expect(sql).toContain("public.project_allowed(s.project_code)");
    expect(sql).toMatch(/revoke all on function public\.apartment_check_report\(\) from public, anon;/);
    expect(sql).toMatch(/grant execute on function public\.apartment_check_report\(\) to authenticated, service_role;/);
  });
  it("მხოლოდ კითხულობს: ცხრილებს არ ქმნის და არ ცვლის", () => {
    const body = sql.replace(/--.*$/gm, "").toLowerCase();
    for (const w of ["insert ", "update ", "delete ", "create table", "alter table", "drop ", "truncate"]) expect(body).not.toContain(w);
    expect(body).toContain("stable");
  });
  it("ჰისნიში ბლოკითაც წყვილდება, Bitrix-ის დუბლიკატებიდან ერთი აიღება", () => {
    expect(sql).toContain("case when b.project = 'HISNI' then upper(replace(coalesce(b.block, ''), ' ', ''))");
    expect(sql).toContain("order by (status is not null) desc, (unit_type is not null) desc, id desc");
    expect(sql).toContain("b.nb = s.nb");
  });
  it("rollback მხოლოდ ფუნქციას შლის", () => {
    expect(rollback).toContain("drop function if exists public.apartment_check_report();");
    expect(rollback.toLowerCase()).not.toContain("drop table");
  });
});

describe("parseAptPayload", () => {
  it("ცარიელი პასუხი არ ტყდება", () => {
    const p = parseAptPayload(null);
    expect(p.rows).toEqual([]);
    expect(p.totals.diff).toBe(0);
    expect(p.synced_at).toBeNull();
  });
  it("რიცხვებს, ცარიელ ველებს და უცნობ ჯგუფს/ველს ასუფთავებს", () => {
    const p = parseAptPayload({
      synced_at: "2026-12-18T19:25:47Z",
      totals: { diff: "2", only_bx: 1 },
      by_field: { price: 1, bogus: 4 },
      rows: [
        { kind: "diff", project: "HISNI", block: "HISNI1", apt_no: "523", bx_id: "59031", site_id: 3940, bx_dups: 5, diffs: ["price", "x"], site_price: "225830", bx_price: 196118.5, site_floor: "", bx_floor: "35" },
        { kind: "ok", project: "SAKENI", apt_no: "1" },
      ],
    });
    expect(p.totals.diff).toBe(2);
    expect(p.by_field).toEqual({ price: 1 });
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ bx_id: 59031, site_price: 225830, diffs: ["price"], site_floor: null, bx_floor: "35", bx_dups: 5 });
  });
});

describe("filterAptRows", () => {
  const rows = demoAptPayload().rows;
  it("ნაგულისხმევად NFS არ ჩანს", () => {
    const out = filterAptRows(rows, EMPTY_APT_FILTERS);
    expect(out.some((r) => r.kind === "nfs")).toBe(false);
    expect(out).toHaveLength(rows.length - 1);
  });
  it("ჯგუფი, პროექტი, ველი და ნომერი", () => {
    expect(filterAptRows(rows, { ...EMPTY_APT_FILTERS, kind: "nfs" }).map((r) => r.apt_no)).toEqual(["41"]);
    expect(filterAptRows(rows, { ...EMPTY_APT_FILTERS, project: "DAIRA" }).map((r) => r.apt_no)).toEqual(["12"]);
    expect(filterAptRows(rows, { ...EMPTY_APT_FILTERS, field: "status" }).map((r) => r.apt_no)).toEqual(["12", "40"]);
    expect(filterAptRows(rows, { ...EMPTY_APT_FILTERS, q: "523" }).map((r) => r.apt_no)).toEqual(["523"]);
    expect(filterAptRows(rows, { ...EMPTY_APT_FILTERS, q: "hisni2" }).map((r) => r.apt_no)).toEqual(["595"]);
  });
});

describe("aptRowsForExport", () => {
  it("სათაური + სტრიქონი, ფასის სხვაობით და ქართული სახელებით", () => {
    const rows = demoAptPayload().rows.filter((r) => r.apt_no === "523");
    const out = aptRowsForExport(rows);
    expect(out).toHaveLength(2);
    expect(out[0][0]).toBe("ჯგუფი");
    expect(out[1].slice(0, 8)).toEqual(["განსხვავდება", "ჰისნი", "HISNI1", "523", "ფასი, ფართი, სართული", 196118.5, 225830, 29711.5]);
  });
});
