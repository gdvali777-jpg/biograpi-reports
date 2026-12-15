/**
 * მონაცემის სიახლე: ბოლო წარმატებული სინქრონიზაცია.
 * ავტომატური სინქი დღეში ერთხელაა (22:00 თბილისი), ამიტომ 26 საათზე ძველი = ერთი ღამე გამოტოვდა.
 */
export const STALE_AFTER_HOURS = 26;

export type Freshness = { at: string | null; stale: boolean; hours: number | null };

export function freshness(at: string | null | undefined, nowMs: number = Date.now()): Freshness {
  if (!at) return { at: null, stale: false, hours: null };
  const ms = new Date(at).getTime();
  if (!Number.isFinite(ms)) return { at: null, stale: false, hours: null };
  const hours = Math.max(0, (nowMs - ms) / 3_600_000);
  return { at, stale: hours > STALE_AFTER_HOURS, hours };
}
