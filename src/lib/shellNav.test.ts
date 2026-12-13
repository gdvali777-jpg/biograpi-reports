import { describe, expect, it } from "vitest";
import { MOBILE_NAV_MAX_PX, isNarrowViewport, nextNavOpen, shellClassName } from "./shellNav";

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
});
