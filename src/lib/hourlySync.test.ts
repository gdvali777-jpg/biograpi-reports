import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { syncCycleLight, syncTriggerLabel } from "./domain";

describe("hourly (light) sync cycle", () => {
  it("a new cycle takes the requested mode", () => {
    expect(syncCycleLight(undefined, true, true)).toBe(true);
    expect(syncCycleLight(true, true, false)).toBe(false);
  });
  it("a full run that continues an open light cycle makes it full", () => {
    expect(syncCycleLight(true, false, false)).toBe(false);
  });
  it("a light run never makes an open full cycle light", () => {
    expect(syncCycleLight(false, false, true)).toBe(false);
    expect(syncCycleLight(undefined, false, true)).toBe(false);
  });
  it("a light run continues an open light cycle as light", () => {
    expect(syncCycleLight(true, false, true)).toBe(true);
  });
  it("labels the run type for admins", () => {
    expect(syncTriggerLabel("hourly")).toBe("საათობრივი");
    expect(syncTriggerLabel("cron")).toBe("ავტომატური");
    expect(syncTriggerLabel("manual")).toBe("ხელით");
  });
});

describe("hourly sync code paths", () => {
  const src = readFileSync("supabase/functions/bitrix-sync/index.ts", "utf8");
  it("only cron calls can ask for a light run", () => {
    expect(src).toContain('const light = viaCron && body.light === true;');
  });
  it("skips the daily parts and the weekly check in a light cycle", () => {
    expect(src).toMatch(/if \(!st\.light\) \{\s*\/\/ ჩარიცხვები/);
    expect(src).toContain('!st.light && reconcileDue(persist.reconcile_at)');
  });
  const mig = readFileSync("supabase/migrations/20261219110000_hourly_sync.sql", "utf8");
  it("schedules work hours only (09:00–20:00 Tbilisi = 05–16 UTC)", () => {
    expect(mig).toContain("'bitrix-sync-hourly', '0 5-16 * * *'");
    expect(mig).toContain("'bitrix-sync-hourly-cont', '5-55/5 5-16 * * *'");
    expect(mig).toContain('{"trigger":"cron","light":true}');
  });
});
