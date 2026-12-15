import { describe, expect, it } from "vitest";
import { mapLimit } from "./mapLimit";

describe("mapLimit", () => {
  it("ინარჩუნებს რიგს და ზღუდავს პარალელიზმს", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 4, 2, 3, 0], 3, async (n) => {
      running++; peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, n));
      running--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30, 0]);
    expect(peak).toBeLessThanOrEqual(3);
  });
  it("ცარიელი სია", async () => {
    expect(await mapLimit([], 4, async (x) => x)).toEqual([]);
  });
  it("შეცდომა გადადის გამომძახებელზე", async () => {
    await expect(mapLimit([1, 2], 2, async (n) => { if (n === 2) throw new Error("boom"); return n; })).rejects.toThrow("boom");
  });
});
