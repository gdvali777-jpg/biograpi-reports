import { describe, expect, it } from "vitest";
import { safeBitrixPortal } from "./domain";
import { bitrixDealUrl } from "./contactDeals";

describe("safeBitrixPortal", () => {
  it("დაშვებული მისამართი", () => {
    expect(safeBitrixPortal("https://crm.biograpi.ge")).toBe("https://crm.biograpi.ge");
    expect(safeBitrixPortal("https://crm.biograpi.ge/")).toBe("https://crm.biograpi.ge");
  });
  it("javascript: და სხვა დომენი ნაგულისხმევით იცვლება", () => {
    expect(safeBitrixPortal("javascript:alert(1)//")).toBe("https://crm.biograpi.ge");
    expect(safeBitrixPortal("https://crm.biograpi.ge.evil.example")).toBe("https://crm.biograpi.ge");
    expect(safeBitrixPortal("http://crm.biograpi.ge")).toBe("https://crm.biograpi.ge");
    expect(safeBitrixPortal(null)).toBe("https://crm.biograpi.ge");
  });
  it("ბმული ყოველთვის https://crm.biograpi.ge-ზე იწყება", () => {
    expect(bitrixDealUrl("javascript:alert(1)//", 5)).toBe("https://crm.biograpi.ge/crm/deal/details/5/");
  });
});
