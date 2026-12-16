// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NO_ACCESS = "წვდომა შეზღუდულია";
const PROFILE_ERROR = "პროფილი ვერ ჩაიტვირთა";
const RETRY = "სცადეთ თავიდან";
const APP_GREETING = "გამარჯობა, ნინო";

type ProfileRow = {
  id: string;
  email: string;
  full_name: string;
  role: "viewer";
  modules: string[];
  active: boolean;
  reports: string[];
  project_scope: string[];
  can_export: boolean;
  can_view_pii: boolean;
};

type ProfileResult = { data: ProfileRow | null; error: { message: string } | null };

const session = { user: { id: "u1", email: "nino@biograpi.ge" } };

const h = vi.hoisted(() => ({
  getSession: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  onAuth: null as ((event: string, session: { user: { id: string; email?: string } } | null) => void) | null,
  mode: "defer" as "defer" | "value" | "reject",
  response: { data: null, error: null } as ProfileResult,
  pending: [] as Array<(value: ProfileResult) => void>,
}));

vi.mock("./lib/supabase", () => ({
  isDemo: false,
  configured: true,
  supabase: {
    auth: {
      getSession: h.getSession,
      setSession: vi.fn(),
      signOut: h.signOut,
      updateUser: vi.fn(),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal2", nextLevel: "aal2" }, error: null }) },
      onAuthStateChange: (cb: (event: string, session: { user: { id: string; email?: string } } | null) => void) => {
        h.onAuth = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => {
            if (h.mode === "reject") return Promise.reject(new Error("network down"));
            if (h.mode === "value") return Promise.resolve(h.response);
            return new Promise<ProfileResult>((resolve) => { h.pending.push(resolve); });
          },
        }),
      }),
    }),
  },
}));

vi.mock("./lib/api", () => ({
  api: {
    invalidate: vi.fn(),
    noteAccess: vi.fn(),
    salesData: vi.fn(async () => null),
    bookingReads: vi.fn(async () => []),
    notificationReads: vi.fn(async () => []),
    markNotificationsRead: vi.fn(async () => {}),
  },
}));

vi.mock("./lib/idbcache", () => ({
  idbClear: vi.fn(async () => {}),
}));

import App from "./App";

let root: Root | null = null;

function activeProfile(active = true): ProfileRow {
  return {
    id: "u1",
    email: "nino@biograpi.ge",
    full_name: "ნინო გელაშვილი",
    role: "viewer",
    modules: ["sales"],
    active,
    reports: ["overview"],
    project_scope: [],
    can_export: false,
    can_view_pii: false,
  };
}

function installMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

function text() {
  return document.body.textContent ?? "";
}

function watchText() {
  const seen: string[] = [];
  const push = () => seen.push(document.body.textContent ?? "");
  push();
  const obs = new MutationObserver(push);
  obs.observe(document.body, { subtree: true, childList: true, characterData: true });
  return {
    saw(needle: string) { return seen.some((chunk) => chunk.includes(needle)); },
    stop() { obs.disconnect(); push(); },
  };
}

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

async function renderApp() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(App)); });
  await flush();
}

function button(label: string) {
  return [...document.querySelectorAll("button")].find((el) => el.textContent === label) as HTMLButtonElement;
}

beforeEach(() => {
  installMatchMedia();
  localStorage.clear();
  h.pending.length = 0;
  h.mode = "defer";
  h.response = { data: null, error: null };
  h.onAuth = null;
  h.getSession.mockReset();
  h.getSession.mockResolvedValue({ data: { session }, error: null });
  window.location.hash = "#/";
  window.location.search = "";
});

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = "";
});

describe("პროფილის კარი", () => {
  it("სტარტის ჩატვირთვის დროს ავტორიზაციის ივენთი NoAccess-ს არ აჩენს და აქტიურ პროფილზე აპს ხსნის", async () => {
    const seen = watchText();
    await renderApp();
    expect(h.pending).toHaveLength(1);

    await act(async () => {
      h.onAuth?.("INITIAL_SESSION", session);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(h.pending).toHaveLength(2);

    await act(async () => {
      h.pending[0]({ data: null, error: null });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(text()).not.toContain(NO_ACCESS);
    expect(text()).toContain("იტვირთება");
    expect(text()).not.toContain(APP_GREETING);

    await act(async () => {
      h.pending[1]({ data: activeProfile(), error: null });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await flush();
    expect(text()).toContain(APP_GREETING);
    expect(text()).not.toContain(NO_ACCESS);
    seen.stop();
    expect(seen.saw(NO_ACCESS)).toBe(false);
  });

  it("პროფილის შეცდომა NoAccess-ს არ აჩენს, ხელახალი ცდა აპს ხსნის და შემდეგი შეცდომა პროფილს ტოვებს", async () => {
    h.mode = "value";
    h.response = { data: null, error: { message: "401" } };
    const seen = watchText();
    await renderApp();
    expect(text()).toContain(PROFILE_ERROR);
    expect(text()).toContain(RETRY);
    expect(text()).not.toContain(NO_ACCESS);

    h.response = { data: activeProfile(), error: null };
    await act(async () => { button(RETRY).click(); });
    await flush();
    expect(text()).toContain(APP_GREETING);
    expect(text()).not.toContain(NO_ACCESS);

    h.response = { data: null, error: { message: "timeout" } };
    await act(async () => {
      h.onAuth?.("TOKEN_REFRESHED", session);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await flush();
    expect(text()).toContain(APP_GREETING);
    expect(text()).not.toContain(NO_ACCESS);
    expect(text()).not.toContain(PROFILE_ERROR);
    seen.stop();
    expect(seen.saw(NO_ACCESS)).toBe(false);
  });

  it("ქსელის უარი NoAccess-ს არ აჩენს", async () => {
    h.mode = "reject";
    await renderApp();
    expect(text()).toContain(PROFILE_ERROR);
    expect(text()).toContain(RETRY);
    expect(text()).not.toContain(NO_ACCESS);
  });

  it("გათიშული პროფილი და ცარიელი სტრიქონი NoAccess-ს აჩენს", async () => {
    h.mode = "value";
    h.response = { data: activeProfile(false), error: null };
    await renderApp();
    expect(text()).toContain(NO_ACCESS);
    expect(text()).toContain("nino@biograpi.ge");
    expect(text()).not.toContain(PROFILE_ERROR);
    expect(text()).not.toContain(APP_GREETING);

    act(() => { root?.unmount(); });
    root = null;
    document.body.innerHTML = "";

    h.response = { data: null, error: null };
    await renderApp();
    expect(text()).toContain(NO_ACCESS);
    expect(text()).not.toContain(PROFILE_ERROR);
    expect(text()).not.toContain(APP_GREETING);
  });
});
