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

import { OTP_INPUT_ERROR, OTP_MAX_LENGTH } from "../lib/authFlow";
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

function codeInput() {
  return document.querySelector("[aria-label='კოდი']") as HTMLInputElement;
}

async function pasteCode(text: string) {
  const input = codeInput();
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type?: string) => (type == null || type === "text" || type === "text/plain" ? text : ""),
    },
  });
  await act(async () => { input.dispatchEvent(event); });
}

async function submitCode(value: string) {
  await setNativeValue(codeInput(), value);
  await act(async () => { button("კოდით დადასტურება").click(); });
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

    await submitCode("123");
    expect(h.verifyOtp).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(OTP_INPUT_ERROR);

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

    await setNativeValue(codeInput(), "482913");
    h.verifyOtp.mockResolvedValue({ data: { session: null }, error: { message: "Email link is invalid or has expired", code: "otp_expired" } });
    await act(async () => { button("კოდით დადასტურება").click(); });
    expect(h.verifyOtp).toHaveBeenCalledTimes(1);
    expect(h.verifyOtp).toHaveBeenCalledWith({ email: "user@biograpi.ge", token: "482913", type: "recovery" });
    expect(h.acceptAuthLink).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("ვადაგასულია");
  });

  it("5 ციფრს უარყოფს და verifyOtp-ს არ ეძახის", async () => {
    window.location.hash = "#/auth/confirm?type=invite&email=user%40biograpi.ge";
    await renderConfirm();
    expect(codeInput().maxLength).toBe(OTP_MAX_LENGTH);
    await submitCode("12345");
    expect(h.verifyOtp).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(OTP_INPUT_ERROR);
  });

  it("6-ციფრიან კოდს იღებს", async () => {
    window.location.hash = "#/auth/confirm?type=invite&email=user%40biograpi.ge";
    await renderConfirm();
    h.verifyOtp.mockResolvedValue({ data: { session: { user: { email: "user@biograpi.ge" } } }, error: null });
    await submitCode("123456");
    expect(h.verifyOtp).toHaveBeenCalledTimes(1);
    expect(h.verifyOtp).toHaveBeenCalledWith({ email: "user@biograpi.ge", token: "123456", type: "invite" });
  });

  it("8-ციფრიან კოდს იღებს", async () => {
    window.location.hash = "#/auth/confirm?type=invite&email=user%40biograpi.ge";
    await renderConfirm();
    h.verifyOtp.mockResolvedValue({ data: { session: { user: { email: "user@biograpi.ge" } } }, error: null });
    await submitCode("60678689");
    expect(h.verifyOtp).toHaveBeenCalledTimes(1);
    expect(h.verifyOtp).toHaveBeenCalledWith({ email: "user@biograpi.ge", token: "60678689", type: "invite" });
  });

  it("11 ციფრს უარყოფს და 10-მდე არ ამოკლებს", async () => {
    window.location.hash = "#/auth/confirm?type=invite&email=user%40biograpi.ge";
    await renderConfirm();
    await pasteCode("12345678901");
    expect(codeInput().value).toBe("12345678901");
    await act(async () => { button("კოდით დადასტურება").click(); });
    expect(h.verifyOtp).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(OTP_INPUT_ERROR);
  });

  it("ჩასმული '6067 8689' ნორმალიზდება 8 ციფრად და იგზავნება", async () => {
    window.location.hash = "#/auth/confirm?type=recovery&email=user%40biograpi.ge";
    await renderConfirm();
    await pasteCode("6067-8689");
    expect(codeInput().value).toBe("60678689");
    await pasteCode("6067 8689");
    expect(codeInput().value).toBe("60678689");
    h.verifyOtp.mockResolvedValue({ data: { session: null }, error: { message: "Token is invalid" } });
    await act(async () => { button("კოდით დადასტურება").click(); });
    expect(h.verifyOtp).toHaveBeenCalledTimes(1);
    expect(h.verifyOtp).toHaveBeenCalledWith({ email: "user@biograpi.ge", token: "60678689", type: "recovery" });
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
