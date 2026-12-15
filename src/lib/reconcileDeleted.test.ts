import { describe, expect, it } from "vitest";
import { bitrixSaysNotFound, reconcileDue, reconcileTooMany } from "./domain";

describe("reconcileDue", () => {
  const now = Date.parse("2026-12-20T18:00:00Z");
  it("პირველად ყოველთვის", () => expect(reconcileDue(null, now)).toBe(true));
  it("7 დღის შემდეგ", () => expect(reconcileDue("2026-12-13T18:00:00Z", now)).toBe(true));
  it("6 დღეში არა", () => expect(reconcileDue("2026-12-14T19:00:00Z", now)).toBe(false));
});

describe("reconcileTooMany", () => {
  it("მცირე რაოდენობა ნორმალურია", () => expect(reconcileTooMany(40, 28_000)).toBe(false));
  it("2%-ზე მეტი — გაჩერება", () => expect(reconcileTooMany(600, 28_000)).toBe(true));
  it("პატარა ბაზაზე 100-მდე ნებადართულია", () => expect(reconcileTooMany(100, 500)).toBe(false));
});

describe("bitrixSaysNotFound", () => {
  it("Not found → წაშლილია", () => expect(bitrixSaysNotFound({ error: "", error_description: "Not found" })).toBe(true));
  it("წვდომის შეცდომა წაშლა არ არის", () => expect(bitrixSaysNotFound({ error: "ACCESS_DENIED", error_description: "Access denied" })).toBe(false));
  it("შეცდომის გარეშე", () => expect(bitrixSaysNotFound(null)).toBe(false));
});
