// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  acceptAuthLink: vi.fn(async () => {}),
  session: null as { user?: { email?: string } } | null,
}));

vi.mock("../lib/supabase", () => ({
  supabase: { auth: { verifyOtp: h.verifyOtp } },
  authLinkError: null,
  authLinkType: null,
  isDemo: false,
  configured: true,
  siteUrl: () => "https://reports.biograpi.ge/",
  supabaseAuthOptions: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "implicit" },
}));

vi.mock("../auth", () => ({
  useAuth: () => ({ session: h.session, acceptAuthLink: h.acceptAuthLink }),
}));

import { AuthConfirmPage } from "./AuthConfirm";

let root: Root | null = null;

async function setNativeValue(input: HTMLInputElement, value: string) {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    proto?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function renderConfirm() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(AuthConfirmPage)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

function button(label: string) {
  return [...document.querySelectorAll("button")].find((el) => el.textContent === label) as HTMLButtonElement;
}

beforeEach(() => {
  h.verifyOtp.mockReset();
  h.acceptAuthLink.mockReset();
  h.acceptAuthLink.mockResolvedValue(undefined);
  h.session = null;
  window.location.hash = "#/";
});

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = "";
});

describe("დადასტურების გვერდი", () => {
  it("verifyOtp არ ეშვება ჩატვირთვაზე და მოკლე კოდზე, მხოლოდ ღილაკზე", async () => {
    window.location.hash = "#/auth/confirm?token_hash=plainhash&type=invite&email=user%40biograpi.ge";
    await renderConfirm();
    expect(h.verifyOtp).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("დადასტურება");
    expect((document.querySelector("input[type=email]") as HTMLInputElement).value).toBe("user@biograpi.ge");

    await setNativeValue(document.querySelector("[aria-label='6-ნიშნა კოდი']") as HTMLInputElement, "123");
    await act(async () => { button("კოდით დადასტურება").click(); });
    expect(h.verifyOtp).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("შეიყვანე 6 ციფრი.");

    h.verifyOtp.mockResolvedValue({ data: { session: { user: { email: "user@biograpi.ge" } } }, error: null });
    await act(async () => { button("დადასტურება").click(); });
    expect(h.verifyOtp).toHaveBeenCalledTimes(1);
    expect(h.verifyOtp).toHaveBeenCalledWith({ token_hash: "plainhash", type: "invite" });
    expect(h.acceptAuthLink).toHaveBeenCalledTimes(1);
  });

  it("კოდი იგზავნება მხოლოდ შეყვანის შემდეგ, ვადაგასული ტოკენი კი ქართულად ჩანს", async () => {
    window.location.hash = "#/auth/confirm?type=recovery&email=user%40biograpi.ge";
    await renderConfirm();
    expect(button("დადასტურება")).toBeUndefined();
    expect(h.verifyOtp).not.toHaveBeenCalled();

    await setNativeValue(document.querySelector("[aria-label='6-ნიშნა კოდი']") as HTMLInputElement, "482913");
    h.verifyOtp.mockResolvedValue({ data: { session: null }, error: { message: "Email link is invalid or has expired", code: "otp_expired" } });
    await act(async () => { button("კოდით დადასტურება").click(); });
    expect(h.verifyOtp).toHaveBeenCalledTimes(1);
    expect(h.verifyOtp).toHaveBeenCalledWith({ email: "user@biograpi.ge", token: "482913", type: "recovery" });
    expect(h.acceptAuthLink).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("ვადაგასულია");
  });

  it("სხვისი სესიისას ჯერ აფრთხილებს და მაინც აჩვენებს დადასტურებას", async () => {
    h.session = { user: { email: "other@biograpi.ge" } };
    window.location.hash = "#/auth/confirm?token_hash=plainhash&type=invite&email=new%40biograpi.ge";
    await renderConfirm();
    expect(h.verifyOtp).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("other@biograpi.ge");
    expect(document.body.textContent).toContain("ჩაანაცვლებს");
    expect(button("დადასტურება")).toBeTruthy();
  });
});
