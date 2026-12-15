import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classifySource } from "./digitalSales";
import { channelGroup, sourceChannel } from "./marketingChannels";

// GD 15.12.2026: „Web - 2027 Banner“ (Bitrix source_id 24) დიჯიტალია.
describe("Web - 2027 Banner (source 24)", () => {
  it("Digital Sales-ში ციფრულია", () => {
    expect(classifySource("24", "Web - 2027 Banner")).toBe("digital");
    expect(classifySource("24", null)).toBe("digital");
  });

  it("Marketing-ში ვებ-გვერდის არხია, დიჯიტალის ჯგუფში", () => {
    expect(sourceChannel("24", "Web - 2027 Banner")).toBe("website");
    expect(sourceChannel("24", null)).toBe("website");
    expect(channelGroup(sourceChannel("24", null))).toBe("digital");
  });

  it("SQL მიგრაცია იმავე წესს იმეორებს და source_groups-ში ციფრულად წერს", () => {
    const sql = readFileSync("supabase/migrations/20261215210000_web_2027_banner_digital.sql", "utf8");
    expect(sql).toMatch(/'24'\s+-- Web - 2027 Banner/);
    expect(sql).toMatch(/'CALLBACK', '24'\s*\n\s*\) then 'website'/);
    expect(sql).toContain("jsonb_build_object('Web - 2027 Banner', 'ციფრული')");
  });
});
