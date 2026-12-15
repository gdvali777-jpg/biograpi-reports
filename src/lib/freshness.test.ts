import { describe, expect, it } from "vitest";
import { freshness, STALE_AFTER_HOURS } from "./freshness";

describe("freshness", () => {
  const now = Date.parse("2026-12-15T18:00:00Z");
  it("ცარიელი თარიღი — უცნობია, გაფრთხილება არ ჩანს", () => {
    expect(freshness(null, now)).toEqual({ at: null, stale: false, hours: null });
    expect(freshness("not-a-date", now).at).toBeNull();
  });
  it("გუშინდელი 22:00-ის სინქი ახალია", () => {
    const f = freshness("2026-12-14T18:00:00Z", now);
    expect(f.stale).toBe(false);
    expect(f.hours).toBe(24);
  });
  it(`${STALE_AFTER_HOURS} საათზე ძველი — გაფრთხილება`, () => {
    expect(freshness("2026-12-14T15:00:00Z", now).stale).toBe(true);
  });
});
