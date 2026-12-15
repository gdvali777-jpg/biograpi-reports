import { api } from "../lib/api";
import { fmtDateTime } from "../lib/format";
import { freshness, STALE_AFTER_HOURS } from "../lib/freshness";
import { useAsync } from "./ui";

/**
 * „მონაცემი: ბოლო სინქრონიზაცია …“ — სათაურის ქვეშ.
 * წყარო: last_successful_sync_at() RPC; თუ ის ჯერ არ არის ბაზაში, fallback = გარიგებების max(synced_at).
 */
export function DataFreshness({ fallback }: { fallback?: string | null }) {
  // async: თუ RPC ჩავარდა ან ჯერ არ არის, შეცდომა promise-ში დარჩება და fallback გამოჩნდება.
  const last = useAsync(async () => api.lastSyncAt(), []);
  if (last.loading && last.data === undefined) return null;
  const f = freshness(last.data ?? fallback ?? null);
  if (!f.at) return null;
  return (
    <p className={`small ${f.stale ? "" : "muted"}`} style={{ margin: "2px 0 0" }} role={f.stale ? "status" : undefined}>
      მონაცემი: ბოლო სინქრონიზაცია {fmtDateTime(f.at)}
      {f.stale && <span className="pill warn" style={{ marginLeft: 8 }}>{STALE_AFTER_HOURS} საათზე ძველია — შეამოწმე სინქრონიზაცია</span>}
    </p>
  );
}
