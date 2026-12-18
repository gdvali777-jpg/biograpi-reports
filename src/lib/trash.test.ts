import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildKpis, isTrashDeal, makeDigitalDeal, projectSplit, trashDropped } from "./digitalSales";
import { funnel, type EnrichedDeal } from "./metrics";
import { normalizeMarketingDeal } from "./marketingDeals";
import { isTrashStage } from "./trash";

describe("Trash (21) — ლიდია, მაგრამ D / F / H / ოდესმე დაჯავშნილი არა", () => {
  it("stage helper", () => {
    expect(isTrashStage("21")).toBe(true);
    expect(isTrashStage(" 21 ")).toBe(true);
    expect(isTrashStage("C21")).toBe(false);
    expect(isTrashStage(null)).toBe(false);
  });

  const all = { in_c: true, in_d_a: true, in_f_a: true, in_h_a: true, in_d_b: true, in_f_b: true, in_h_b: true, class_source: "digital" as const, class_info: "digital" as const };
  const deals = [
    makeDigitalDeal({ deal_id: 94579, ...all, is_junk: true, junk_stage: "21", stage_id_at_cutoff: "21", project_raw: "HISNI" }),
    makeDigitalDeal({ deal_id: 2, ...all, stage_id_at_cutoff: "UC_CJOUU6", project_raw: "HISNI" }),
    makeDigitalDeal({ deal_id: 3, ...all, is_junk: true, junk_stage: "LOSE", stage_id_at_cutoff: "LOSE", project_raw: "HISNI" }),
  ];

  it("digital: Trash stays in C, drops out of D / F / H in both modes; other junk unchanged", () => {
    expect(isTrashDeal(deals[0])).toBe(true);
    for (const mode of ["A", "B"] as const) {
      const k = buildKpis(deals, mode, "all");
      expect(k.cDig).toBe(3);
      expect([k.d, k.f, k.h]).toEqual([2, 2, 2]);
    }
    expect(trashDropped(deals, "A")).toEqual({ d: 1, f: 1, h: 1 });
    expect(projectSplit(deals, "A", "h")[0].total).toBe(2);
    expect(projectSplit(deals, "A", "c")[0].total).toBe(3);
  });

  it("sales funnel: Trash counts as a lead only", () => {
    const d = (stage_id: string, maxRank: number) => ({ stage_id, maxRank } as unknown as EnrichedDeal);
    expect(funnel([d("21", 4), d("UC_CJOUU6", 3), d("NEW", 1)])).toEqual({ leads: 3, active: 1, booked: 1, contracted: 1 });
  });

  it("marketing: ever booked is false for Trash, remembered as trash_was_booked", () => {
    const t = normalizeMarketingDeal({ deal_id: 1, is_booked: true, is_trash: true });
    expect(t.is_booked).toBe(false);
    expect(t.trash_was_booked).toBe(true);
    const ok = normalizeMarketingDeal({ deal_id: 2, is_booked: true, is_trash: false });
    expect(ok.is_booked).toBe(true);
    expect(ok.trash_was_booked).toBe(false);
  });

  it("migration patches only D / F / H lines with exact-once checks; rollback removes the condition", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261218190000_digital_trend_trash_excluded.sql", import.meta.url), "utf8");
    expect(sql.match(/coalesce\(r\.junk_stage, ''\) <> '21'/g)?.length).toBe(13);
    expect(sql).toContain("not found exactly once; nothing changed");
    expect(sql).not.toMatch(/in_c\b|in_j\b/);
    const rb = readFileSync(new URL("../../supabase/rollback/20261218190000_rollback.sql", import.meta.url), "utf8");
    expect(rb).toContain("execute replace(v_def, v_cond, '')");
  });
});
