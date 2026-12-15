import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth";
import { api } from "../lib/api";
import { bookingBreachNotices, buildBookingRows, type BookingNotice } from "../lib/bookingSla";
import { canSeeReport, projectAllowed } from "../lib/domain";
import { go } from "../router";
import { useAsync } from "./ui";

const SAVE_ERROR = "შენახვა ვერ მოხერხდა, სცადეთ თავიდან";
const READS_ERROR = "წაკითხვის სტატუსი ვერ ჩაიტვირთა. განაახლეთ გვერდი.";

export function NotificationBell() {
  const { profile } = useAuth();
  const allowed = canSeeReport(profile, "booking_sla");
  const sales = useAsync(() => (allowed ? api.bookingNotices() : Promise.resolve(null)), [allowed, profile?.id]);
  const reads = useAsync(() => (allowed ? api.notificationReads() : Promise.resolve([] as string[])), [allowed, profile?.id]);
  const legacy = useAsync(() => (allowed ? api.bookingReads() : Promise.resolve([] as number[])), [allowed, profile?.id]);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"unread" | "read">("unread");
  const [extra, setExtra] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pending = useRef(new Set<string>());
  const importedFor = useRef<string | null>(null);

  const seen = useMemo(() => {
    const next = new Set(reads.data ?? []);
    for (const key of extra) next.add(key);
    return next;
  }, [reads.data, extra]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const notices = useMemo(() => {
    if (!sales.data) return [];
    return bookingBreachNotices(buildBookingRows(sales.data)).filter((item) => projectAllowed(profile, item.project));
  }, [sales.data, profile]);
  const unread = useMemo(() => notices.filter((item) => !seen.has(item.key)), [notices, seen]);
  const readItems = useMemo(() => notices.filter((item) => seen.has(item.key)), [notices, seen]);

  useEffect(() => {
    const userId = profile?.id ?? "";
    if (!userId || importedFor.current === userId) return;
    if (!reads.data || !legacy.data || !sales.data || sales.error) return;
    const legacyIds = new Set(legacy.data);
    const already = new Set(reads.data);
    const keys = notices
      .filter((item) => legacyIds.has(item.id) && item.key && !already.has(item.key))
      .map((item) => item.key);
    importedFor.current = userId;
    if (!keys.length) return;
    setExtra((prev) => [...new Set([...prev, ...keys])]);
    void api.markNotificationsRead(keys).catch(() => {
      setExtra((prev) => prev.filter((key) => !keys.includes(key)));
      setSaveError(SAVE_ERROR);
    });
  }, [profile?.id, reads.data, legacy.data, sales.data, sales.error, notices]);

  if (!allowed) return null;

  async function mark(keys: string[]) {
    const unique = [...new Set(keys)].filter((key) => key && !seen.has(key) && !pending.current.has(key));
    if (!unique.length) return;
    for (const key of unique) pending.current.add(key);
    setSaveError(null);
    setExtra((prev) => [...new Set([...prev, ...unique])]);
    try {
      await api.markNotificationsRead(unique);
    } catch {
      setExtra((prev) => prev.filter((key) => !unique.includes(key)));
      setSaveError(SAVE_ERROR);
    } finally {
      for (const key of unique) pending.current.delete(key);
    }
  }

  function openDeal(item: BookingNotice) {
    void mark([item.key]);
    setOpen(false);
    go(`/sales/booking?sla=breach&deal=${item.id}`);
  }

  function toggle() {
    setOpen((value) => {
      const next = !value;
      if (next) setView("unread");
      return next;
    });
  }

  const visible = view === "unread" ? unread : readItems;
  const badge = unread.length;
  const label = sales.error
    ? "შეტყობინებები, ჯავშნის მონაცემები ვერ ჩაიტვირთა"
    : reads.error
      ? "შეტყობინებები, წაკითხვის სტატუსი ვერ ჩაიტვირთა"
      : badge
        ? `შეტყობინებები, ${badge} წაუკითხავი`
        : "შეტყობინებები";

  return (
    <div className="bell" ref={box}>
      <button
        className={`bell-btn${sales.error || reads.error ? " error" : ""}`}
        aria-label={label}
        aria-expanded={open}
        onClick={toggle}
      >
        <BellIcon />
        {badge > 0 && <span className="bell-badge">{badge > 99 ? "99+" : badge}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="ჯავშნის SLA შეტყობინებები">
          <div className="bell-head">
            <div>
              <b>ჯავშნის SLA</b>
              <div className="small muted">აქტიური დარღვევა, 7 დღეზე მეტი</div>
            </div>
          </div>
          <div className="bell-actions">
            <div className="bell-tabs" role="tablist" aria-label="ნოტიფიკაციები">
              <button type="button" role="tab" aria-selected={view === "unread"} onClick={() => setView("unread")}>
                წაუკითხავი ({unread.length})
              </button>
              <button type="button" role="tab" aria-selected={view === "read"} onClick={() => setView("read")}>
                წაკითხული
              </button>
            </div>
            {view === "unread" && (
              <button type="button" className="btn sm ghost" disabled={!unread.length} onClick={() => void mark(unread.map((item) => item.key))}>
                ყველას წაკითხვა
              </button>
            )}
          </div>
          <ul className="bell-list">
            {sales.loading && <li className="bell-status">იტვირთება…</li>}
            {!sales.loading && sales.error && (
              <li className="bell-error" role="alert">ჯავშნის მონაცემები ვერ ჩაიტვირთა. განაახლეთ გვერდი.</li>
            )}
            {!sales.loading && !sales.error && reads.error && (
              <li className="bell-error" role="alert">{READS_ERROR}</li>
            )}
            {!sales.loading && !sales.error && saveError && (
              <li className="bell-error" role="alert">{saveError}</li>
            )}
            {!sales.loading && !sales.error && visible.map((item) => (
              <li key={item.key} className={view === "read" ? "read" : ""}>
                <button type="button" className="bell-jump" onClick={() => openDeal(item)}>
                  <b>{item.project} · {item.floor ? `სართ. ${item.floor}` : "სართ. —"} / {item.apartment ? `№ ${item.apartment}` : "№ —"}</b>
                  <span>{item.stageName} · {item.days} დღე · {item.manager}</span>
                </button>
                {view === "unread" && (
                  <button type="button" className="btn sm ghost" onClick={() => void mark([item.key])}>წაკითხვა</button>
                )}
              </li>
            ))}
            {!sales.loading && !sales.error && !visible.length && (
              <li className="empty">{view === "unread" ? "წაუკითხავი ნოტიფიკაცია არ არის" : "წაკითხული ნოტიფიკაცია არ არის"}</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9a6 6 0 1 1 12 0c0 7 3 7 3 7H3s3 0 3-7" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  );
}
