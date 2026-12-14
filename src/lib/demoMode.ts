/**
 * Build-time gate for `?demo`.
 *
 * - `VITE_ENABLE_DEMO=true` keeps demo (CI / PR builds).
 * - `VITE_ENABLE_DEMO=false` forces it off (production Pages in deploy.yml).
 * - Vite mode `preview` (`npm run preview`) keeps it when the flag is unset.
 * - Unset on a production build is off, so the demo branch can be tree-shaken.
 * - Unset when `prod` is false (vite dev / vitest) stays on.
 */
export function demoBuildEnabled(
  prod: boolean,
  enableDemo: string | boolean | undefined,
  mode?: string,
): boolean {
  if (enableDemo === true || enableDemo === "true") return true;
  if (enableDemo === false || enableDemo === "false") return false;
  if (mode === "preview") return true;
  return !prod;
}

/** Same rule as `isDemo` in supabase.ts, with the build gate passed in. */
export function demoActive(enabled: boolean, configured: boolean, search: string): boolean {
  if (!enabled) return false;
  return !configured || new URLSearchParams(search).has("demo");
}
