// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ resetPasswordForEmail: vi.fn() }));

vi.mock("../lib/supabase", () => ({
  supabase: { auth: { resetPasswordForEmail: h.resetPasswordForEmail, signInWithPassword: vi.fn() } },
  authLinkError: null,
  authLinkType: null,
  siteUrl: () => "https://reports.biograpi.ge/",
  isDemo: false,
  configured: true,
}));

import { LoginPage } from "./AuthPages";

let root: Root | null = null;

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = "";
});

describe("პაროლის აღდგენის ტექსტი", () => {
  it("წერილის გაგზავნას ტოვებს და კოდის ეკრანზე გადასვლას სთავაზობს", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root!.render(createElement(LoginPage)); });
    const forgot = [...document.querySelectorAll("button")].find((el) => el.textContent === "დაგავიწყდა პაროლი?") as HTMLButtonElement;
    await act(async () => { forgot.click(); });
    expect(document.body.textContent).toContain("თუ წერილი არ მოვიდა, მიმართეთ ადმინისტრატორს.");
    const link = document.querySelector("a[href='#/auth/confirm?type=recovery']");
    expect(link?.textContent).toBe("კოდის შეყვანა");
    expect(h.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});
