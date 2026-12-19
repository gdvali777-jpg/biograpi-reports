// ავტომატური გასვლა უმოქმედობისას: დრო ყველა გახსნილ ტაბს შორის საერთოა (localStorage).
export const IDLE_LIMIT_MS = 20 * 60 * 1000;
export const IDLE_WARN_MS = 60 * 1000;
export const IDLE_KEY = "idle-last-activity";

export type IdleState = { kind: "active" } | { kind: "warn"; secondsLeft: number } | { kind: "expired" };

export function idleState(now: number, lastActivity: number, limit = IDLE_LIMIT_MS, warn = IDLE_WARN_MS): IdleState {
  const left = limit - (now - lastActivity);
  if (left <= 0) return { kind: "expired" };
  if (left <= warn) return { kind: "warn", secondsLeft: Math.ceil(left / 1000) };
  return { kind: "active" };
}

export function readLastActivity(fallback: number): number {
  try {
    const v = Number(localStorage.getItem(IDLE_KEY));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch { return fallback; }
}

export function writeLastActivity(t: number): void {
  try { localStorage.setItem(IDLE_KEY, String(t)); } catch { /* */ }
}
