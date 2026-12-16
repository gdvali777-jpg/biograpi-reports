import { describe, expect, it } from "vitest";
import { tokenAal } from "./jwt";

const jwt = (payload: object) => `x.${btoa(JSON.stringify(payload)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.y`;

describe("tokenAal", () => {
  it("reads the aal claim", () => {
    expect(tokenAal(jwt({ aal: "aal2" }))).toBe("aal2");
    expect(tokenAal(jwt({ aal: "aal1" }))).toBe("aal1");
  });
  it("returns null for a broken token", () => {
    expect(tokenAal("nope")).toBeNull();
  });
});
