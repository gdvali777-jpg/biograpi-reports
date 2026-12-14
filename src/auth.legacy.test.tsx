// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "./auth";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  setSession: vi.fn(),
  getSession: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  idbClear: vi.fn(async () => {}),
  invalidate: vi.fn(),
  noteAccess: vi.fn(),
  profileReads: 0,
  profile: null as { id: string; email: string; full_name: string; active: boolean } | null,
  onAuth: null as ((event: string, session: { user: { id: string; email?: string } } | null) => void) | null,
}));

vi.mock("./lib/supabase", () => ({
  isDemo: false,
  supabase: {
    auth: {
      setSession: h.setSession,
      getSession: h.getSession,
      signOut: h.signOut,
      onAuthStateChange: (cb: (event: string, session: { user: { id: string; email?: string } } | null) => void) => {
        h.onAuth = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            h.profileReads += 1;
            return { data: h.profile, error: null };
          },
        }),
      }),
    }),
  },
}));

vi.mock("./lib/api", () => ({
  api: { invalidate: h.invalidate, noteAccess: h.noteAccess },
}));

vi.mock("./lib/idbcache", () => ({
  idbClear: h.idbClear,
}));

import { AuthProvider } from "./auth";

let root: Root | null = null;

function Probe() {
  const { needsPassword, profile, acceptAuthLink, signOut } = useAuth();
  return createElement("div", null,
    createElement("span", { "data-needs": needsPassword ? "1" : "0", "data-profile": profile?.email ?? "" }),
    createElement("button", { type: "button", onClick: () => { void acceptAuthLink(); } }, "adopt"),
    createElement("button", { type: "button", onClick: () => { void signOut(); } }, "out"),
  );
}

function profileEmail() {
  return document.querySelector("[data-profile]")?.getAttribute("data-profile") ?? "";
}

async function renderAuth() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(AuthProvider, null, createElement(Probe))); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = "";
});

describe("ძველი იმპლიციტური ფრაგმენტი", () => {
  it("access_token სესიას თავად აყენებს და confirm-ის token_hash-ს არ ეხება", async () => {
    h.setSession.mockReset();
    h.getSession.mockReset();
    h.setSession.mockResolvedValue({ data: { session: { user: { id: "u1", email: "a@b.ge" } } }, error: null });
    h.getSession.mockResolvedValue({ data: { session: null }, error: null });
    window.location.hash = "#access_token=aaa&refresh_token=bbb&type=invite";
    await renderAuth();
    expect(h.setSession).toHaveBeenCalledWith({ access_token: "aaa", refresh_token: "bbb" });
    expect(h.getSession).not.toHaveBeenCalled();
    expect(document.querySelector("[data-needs]")?.getAttribute("data-needs")).toBe("1");
    expect(window.location.hash === "#/" || window.location.hash === "").toBe(true);

    act(() => { root?.unmount(); });
    h.setSession.mockClear();
    h.getSession.mockClear();
    window.location.hash = "#/auth/confirm?token_hash=plainhash&type=invite&email=a%40b.ge";
    await renderAuth();
    expect(h.setSession).not.toHaveBeenCalled();
    expect(h.getSession).toHaveBeenCalled();
    expect(window.location.hash).toContain("token_hash=plainhash");
    expect(document.querySelector("[data-needs]")?.getAttribute("data-needs")).toBe("0");
  });

  it("დადასტურების შემდეგ ქეში ისე იწმინდება, როგორც გასვლისას, სესიის გაუქმების გარეშე", async () => {
    h.setSession.mockReset();
    h.getSession.mockReset();
    h.signOut.mockClear();
    h.idbClear.mockClear();
    h.invalidate.mockClear();
    h.getSession.mockResolvedValue({ data: { session: null }, error: null });
    window.location.hash = "#/";
    await renderAuth();
    h.idbClear.mockClear();
    h.invalidate.mockClear();
    await act(async () => { (document.querySelector("button") as HTMLButtonElement).click(); });
    expect(h.idbClear).toHaveBeenCalled();
    expect(h.invalidate).toHaveBeenCalled();
    expect(h.signOut).not.toHaveBeenCalled();
    expect(document.querySelector("[data-needs]")?.getAttribute("data-needs")).toBe("1");

    h.idbClear.mockClear();
    h.invalidate.mockClear();
    await act(async () => { ([...document.querySelectorAll("button")].find((el) => el.textContent === "out") as HTMLButtonElement).click(); });
    expect(h.idbClear).toHaveBeenCalled();
    expect(h.invalidate).toHaveBeenCalled();
    expect(h.signOut).toHaveBeenCalled();
  });

  it("დადასტურების შემდეგ პროფილი ხელახლა იტვირთება და ცარიელი არ რჩება", async () => {
    h.setSession.mockReset();
    h.getSession.mockReset();
    h.idbClear.mockReset();
    h.idbClear.mockResolvedValue(undefined);
    h.profileReads = 0;
    h.profile = null;
    h.onAuth = null;
    const session = { user: { id: "u-new", email: "new@biograpi.ge" } };
    h.getSession.mockResolvedValue({ data: { session: null }, error: null });
    window.location.hash = "#/";
    await renderAuth();
    h.profile = { id: "u-new", email: "new@biograpi.ge", full_name: "ნინო", active: true };
    h.getSession.mockResolvedValue({ data: { session }, error: null });
    await act(async () => {
      h.onAuth?.("SIGNED_IN", session);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(profileEmail()).toBe("new@biograpi.ge");
    const readsAfterEvent = h.profileReads;
    expect(readsAfterEvent).toBeGreaterThan(0);

    await act(async () => { (document.querySelector("button") as HTMLButtonElement).click(); });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(profileEmail()).toBe("new@biograpi.ge");
    expect(h.profileReads).toBeGreaterThan(readsAfterEvent);
    expect(document.querySelector("[data-needs]")?.getAttribute("data-needs")).toBe("1");
  });

  it("ქეშის წაშლის შეცდომა დადასტურებას არ აჩერებს და საიდუმლოს არ ლოგავს", async () => {
    h.getSession.mockReset();
    h.idbClear.mockReset();
    h.invalidate.mockClear();
    h.getSession.mockResolvedValue({ data: { session: { user: { id: "u-new", email: "new@biograpi.ge" } } }, error: null });
    h.profile = { id: "u-new", email: "new@biograpi.ge", full_name: "ნინო", active: true };
    const secret = "secret-token-value";
    h.idbClear.mockRejectedValueOnce(new Error(`QuotaExceeded ${secret}`));
    window.location.hash = "#/";
    await renderAuth();
    const sink = (["log", "warn", "error"] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    try {
      await act(async () => { (document.querySelector("button") as HTMLButtonElement).click(); });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      const logged = sink.flatMap((spy) => spy.mock.calls.flat().map(String)).join("\n");
      expect(logged).not.toContain(secret);
      expect(document.querySelector("[data-needs]")?.getAttribute("data-needs")).toBe("1");
      expect(profileEmail()).toBe("new@biograpi.ge");
      expect(h.invalidate).toHaveBeenCalled();
    } finally {
      sink.forEach((spy) => spy.mockRestore());
    }
  });
});
