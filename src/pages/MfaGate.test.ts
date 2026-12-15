// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mfa = vi.hoisted(() => ({
  getAuthenticatorAssuranceLevel: vi.fn(),
  listFactors: vi.fn(),
  unenroll: vi.fn(async () => ({ error: null })),
  enroll: vi.fn(),
  challengeAndVerify: vi.fn(),
}));
vi.mock("../lib/supabase", () => ({ supabase: { auth: { mfa } }, authLinkError: null, siteUrl: () => "" }));
vi.mock("../auth", () => ({ useAuth: () => ({ signOut: vi.fn() }) }));

import { MfaGate, needsMfa } from "./MfaGate";

let root: Root | null = null;
let host: HTMLDivElement;
async function mount() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(MfaGate, null, createElement("div", { id: "app" }, "APP"))); });
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
const aal = (currentLevel: string) => ({ data: { currentLevel, nextLevel: currentLevel }, error: null });

describe("needsMfa", () => {
  it("applies to super admins and admins only", () => {
    expect(needsMfa({ role: "super_admin" })).toBe(true);
    expect(needsMfa({ role: "admin" })).toBe(true);
    expect(needsMfa({ role: "viewer", email: "g.dvali@biograpi.ge" })).toBe(true);
    expect(needsMfa({ role: "viewer", email: "x@biograpi.ge" })).toBe(false);
    expect(needsMfa(null)).toBe(false);
  });
});

describe("MfaGate", () => {
  it("lets an aal2 session straight through", async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(aal("aal2"));
    await mount();
    expect(host.querySelector("#app")).toBeTruthy();
  });

  it("shows a QR code for a first-time admin and opens the app after a good code", async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(aal("aal1"));
    mfa.listFactors.mockResolvedValue({ data: { totp: [], all: [{ id: "old", factor_type: "totp", status: "unverified" }] }, error: null });
    mfa.enroll.mockResolvedValue({ data: { id: "f1", totp: { qr_code: "data:image/svg+xml;utf-8,<svg/>", secret: "ABC" } }, error: null });
    mfa.challengeAndVerify.mockResolvedValue({ error: null });
    await mount();
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "old" });
    expect(host.querySelector("img")).toBeTruthy();
    const input = host.querySelector("input")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "123456");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "123456" });
    expect(host.querySelector("#app")).toBeTruthy();
  });

  it("asks an enrolled admin for a code and keeps the app closed on a wrong code", async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(aal("aal1"));
    mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "f2", status: "verified" }], all: [] }, error: null });
    mfa.challengeAndVerify.mockResolvedValue({ error: { message: "bad" } });
    await mount();
    expect(mfa.enroll).not.toHaveBeenCalled();
    const input = host.querySelector("input")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "000000");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(host.querySelector("#app")).toBeNull();
    expect(host.textContent).toContain("კოდი არასწორია");
  });
});
