import { describe, expect, it } from "vitest";
import { SOON_BADGE, SOON_MODULE_KEYS, soonModule } from "./soonModules";

describe("მალე დაემატება", () => {
  it("ოპერაციებს, მარკეტინგს და ფინანსებს აქვს სათაური, აღწერა და ბეჯი", () => {
    expect([...SOON_MODULE_KEYS]).toEqual(["operations", "marketing", "finance"]);
    for (const key of SOON_MODULE_KEYS) {
      const copy = soonModule(key);
      expect(copy?.badge).toBe(SOON_BADGE);
      expect(copy?.title.length).toBeGreaterThan(0);
      expect(copy?.description.length).toBeGreaterThan(20);
      expect(copy?.description).not.toMatch(/^\s*$/);
    }
    expect(soonModule("operations")?.title).toBe("ოპერაციები");
    expect(soonModule("marketing")?.title).toBe("მარკეტინგი");
    expect(soonModule("finance")?.title).toBe("ფინანსები");
  });

  it("გაყიდვები ამ ცარიელ მდგომარეობაში არ შედის", () => {
    expect(soonModule("sales")).toBeNull();
  });
});
