import { describe, expect, it } from "vitest";
import { nextModifyWatermark, redactSyncSecrets } from "./domain";

describe("nextModifyWatermark", () => {
  it("ციკლის დაწყებამდე 15 წუთით ჩერდება, როცა max ციკლის შიგნითაა", () => {
    expect(nextModifyWatermark("2026-12-15T18:40:00.000Z", "2026-12-15T18:00:00.000Z")).toBe("2026-12-15T17:45:00.000Z");
  });
  it("ძველ max-ს არ ცვლის, თუ ის ციკლამდეა", () => {
    expect(nextModifyWatermark("2026-12-15T10:00:00.000Z", "2026-12-15T18:00:00.000Z")).toBe("2026-12-15T10:00:00.000Z");
  });
  it("ძველი ციკლი started_at-ის გარეშე — ძველი ქცევა", () => {
    expect(nextModifyWatermark("2026-12-15T18:40:00.000Z", undefined)).toBe("2026-12-15T18:40:00.000Z");
  });
  it("ცვლილება არ ყოფილა — null (ძველი watermark რჩება)", () => {
    expect(nextModifyWatermark(null, "2026-12-15T18:00:00.000Z")).toBeNull();
  });
});

describe("redactSyncSecrets", () => {
  it("webhook-ის ტოკენს შლის URL-იდან", () => {
    const msg = "error sending request for url (https://crm.example.ge/rest/1/abcDEF123xyz/crm.deal.list.json): timed out";
    const out = redactSyncSecrets(msg);
    expect(out).not.toContain("abcDEF123xyz");
    expect(out).toContain("/rest/1/***/crm.deal.list.json");
  });
  it("ცნობილ საიდუმლოს ნებისმიერ ადგილას შლის", () => {
    expect(redactSyncSecrets("secret=s3cr3t-value here", ["s3cr3t-value"])).toBe("secret=*** here");
  });
  it("ჩვეულებრივ ტექსტს არ ცვლის", () => {
    expect(redactSyncSecrets("deals: duplicate key")).toBe("deals: duplicate key");
  });
});
