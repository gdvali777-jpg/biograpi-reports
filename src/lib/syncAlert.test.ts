import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const mig = readFileSync("supabase/migrations/20261219120000_sync_alert.sql", "utf8");

describe("sync failure alert", () => {
  it("keeps the webhook address out of the repository (Vault only)", () => {
    expect(mig).not.toMatch(/hooks\.zapier\.com\/hooks\/catch/);
    expect(mig).toContain("vault.decrypted_secrets where name = 'sync_alert_webhook'");
  });
  it("checks every 15 minutes and caps mail at 4 a day", () => {
    expect(mig).toContain("cron.schedule('sync-alert', '*/15 * * * *'");
    expect(mig).toContain("if sent_today >= 4 then return 'daily-limit'");
  });
  it("is not callable by app users", () => {
    expect(mig).toContain("revoke all on function public.sync_alert_check() from public, anon, authenticated;");
  });
});
