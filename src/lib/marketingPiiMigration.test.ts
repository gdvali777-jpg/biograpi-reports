import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("marketing PII მიგრაცია", () => {
  it("დროებითი ვერსია migration.v2.sql-ის ბაიტებია", async () => {
    const text = readFileSync(new URL("../../supabase/migrations/20261216000000_marketing_pii_gating.sql", import.meta.url), "utf8");
    expect(await sha256(text)).toBe("79b1070bf90ed7b456ebbd08816860ee3234dd4553d05af131cc7bea21876c2b");
    expect(text).toContain("has_ad_id boolean");
    expect(text).toContain("marketing_demographics");
    expect(text).toContain("revoke all on function public.marketing_demographics(date, date, text) from public, anon");
    expect(text).toContain("grant execute on function public.marketing_demographics(date, date, text) to authenticated, service_role");
  });
});
