import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODULES } from "./types";
import { MOBILE_NAV_MAX_PX, isNarrowViewport, legacySalesDigitalRedirect, moduleSoonTag, nextNavOpen, shellClassName } from "./shellNav";

describe("მობილური მენიუ", () => {
  it("390×844 ითვლება ვიწრო ეკრანად, დესკტოპი კი არა", () => {
    expect(MOBILE_NAV_MAX_PX).toBe(860);
    expect(isNarrowViewport(390)).toBe(true);
    expect(isNarrowViewport(844)).toBe(true);
    expect(isNarrowViewport(860)).toBe(true);
    expect(isNarrowViewport(861)).toBe(false);
    expect(isNarrowViewport(1280)).toBe(false);
  });

  it("დესკტოპზე რჩება შეკეცილი მენიუ და მობილური დროუერი არ იხსნება", () => {
    expect(shellClassName({ collapsed: true, narrow: false, navOpen: true })).toBe("shell collapsed");
    expect(shellClassName({ collapsed: false, narrow: false, navOpen: false })).toBe("shell");
  });

  it("ვიწრო ეკრანზე დროუერი იხსნება სრული მენიუთი, შეკეცვის კლასის გარეშე", () => {
    expect(shellClassName({ collapsed: true, narrow: true, navOpen: false })).toBe("shell");
    expect(shellClassName({ collapsed: true, narrow: true, navOpen: true })).toBe("shell nav-open");
  });

  it("ნავიგაცია და დახურვა ხურავს დროუერს", () => {
    expect(nextNavOpen(false, "toggle")).toBe(true);
    expect(nextNavOpen(true, "toggle")).toBe(false);
    expect(nextNavOpen(true, "close")).toBe(false);
    expect(nextNavOpen(true, "navigate")).toBe(false);
  });

  it("მარკეტინგი აქტიური მოდულია და მალე ბეჯი არ აქვს", () => {
    const marketing = MODULES.find((item) => item.key === "marketing");
    expect(marketing?.enabled).toBe(true);
    expect(moduleSoonTag(true)).toBeUndefined();
    expect(moduleSoonTag(!!marketing?.enabled)).toBeUndefined();
    expect(moduleSoonTag(false)).toBe("მალე");
    const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
    const sales = readFileSync(new URL("../pages/sales/SalesPage.tsx", import.meta.url), "utf8");
    const marketingPage = readFileSync(new URL("../pages/marketing/MarketingPage.tsx", import.meta.url), "utf8");
    expect(app).toContain("legacySalesDigitalRedirect");
    expect(app).toContain("MarketingPage");
    expect(app).not.toContain('top === "marketing" || top === "finance"');
    expect(sales).not.toContain("დიჯიტალ გაყიდვები");
    expect(marketingPage).toContain("დიჯიტალ გაყიდვები");
    expect(marketingPage).toContain("მარკეტინგის ანალიტიკა");
    expect(marketingPage).toContain("/marketing/");
  });

  it("#/sales/digital გადადის #/marketing/digital-ზე", () => {
    expect(legacySalesDigitalRedirect("/sales/digital")).toBe("/marketing/digital");
    expect(legacySalesDigitalRedirect("/sales/digital?x=1")).toBe("/marketing/digital");
    expect(legacySalesDigitalRedirect("/sales/overview")).toBeNull();
    expect(legacySalesDigitalRedirect("/marketing/digital")).toBeNull();
    expect(legacySalesDigitalRedirect("/marketing")).toBeNull();
  });
});
