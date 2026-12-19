// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../auth", () => ({ useAuth: () => ({ session: null, signOut: vi.fn() }) }));
let root: Root | null = null;
let host: HTMLDivElement;
function render(onExpire: () => void) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root!.render(createElement(IdleTimer, { onExpire })); });
}
const dialog = () => document.querySelector('[role="alertdialog"]');
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === text)!;
import { IdleTimer } from "./IdleLogout";
import { IDLE_KEY, idleState } from "../lib/idle";

describe("idleState", () => {
  it("is active, then warns in the last minute, then expires at 20 minutes", () => {
    expect(idleState(19 * 60_000 - 1, 0).kind).toBe("active");
    expect(idleState(19 * 60_000 + 30_000, 0)).toEqual({ kind: "warn", secondsLeft: 30 });
    expect(idleState(20 * 60_000, 0).kind).toBe("expired");
    expect(idleState(5 * 60_000, 0).kind).toBe("active");
  });
});

describe("IdleTimer", () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
  afterEach(() => { act(() => root?.unmount()); host.remove(); vi.useRealTimers(); });

  it("warns at 19 minutes and signs out at 20 minutes without activity", () => {
    const onExpire = vi.fn();
    render(onExpire);
    act(() => { vi.advanceTimersByTime(19 * 60_000 + 1000); });
    expect(dialog()).toBeTruthy();
    expect(onExpire).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("activity and the stay button reset the timer", () => {
    const onExpire = vi.fn();
    render(onExpire);
    act(() => { vi.advanceTimersByTime(3 * 60_000); });
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })); });
    act(() => { vi.advanceTimersByTime(19 * 60_000 + 1000); });
    act(() => { button("დარჩენა").click(); });
    expect(dialog()).toBeNull();
    act(() => { vi.advanceTimersByTime(3 * 60_000); });
    expect(onExpire).not.toHaveBeenCalled();
  });

  it("activity in another tab (shared storage) keeps this tab signed in", () => {
    const onExpire = vi.fn();
    render(onExpire);
    act(() => { vi.advanceTimersByTime(15 * 60_000); });
    localStorage.setItem(IDLE_KEY, String(Date.now()));
    act(() => { vi.advanceTimersByTime(15 * 60_000); });
    expect(onExpire).not.toHaveBeenCalled();
  });
});
