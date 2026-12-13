import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth";
import { api } from "../lib/api";
import { bookingBreachNotices, buildBookingRows } from "../lib/bookingSla";
import { canSeeReport, projectAllowed } from "../lib/domain";
import { go } from "../router";
import { useAsync } from "./ui";

export function NotificationBell() {
  const { profile } = useAuth();
  const allowed = canSeeReport(profile, "booking_sla");
  const sales = useAsync(() => (allowed ? api.salesData() : Promise.resolve(null)), [allowed, profile?.id]);
  const reads = useAsync(() => (allowed ? api.bookingReads() : Promise.resolve([] as number[])), [allowed, profile?.id]);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { if (reads.data) setSeen(new Set(reads.data)); }, [reads.data]);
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
  const unread = notices.filter((item) => !seen.has(item.id));

  if (!allowed) return null;

  async function mark(ids: number[]) {
    if (!ids.length) return;
    setSeen((prev) => new Set([...prev, ...ids]));
    setBusy(true);
    try { await api.markBookingReads(ids); }
    finally { setBusy(false); }
  }

  return (
    <div className="bell" ref={box}>
      <button
        className={`bell-btn${sales.error ? " error" : ""}`}
        aria-label={sales.error ? "შეტყობინებები, ჯავშნის მონაცემები ვერ ჩაიტვირთა" : unread.length ? `შეტყობინებები, ${unread.length} წაუკითხავი` : "შეტყობინებები"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <BellIcon />
        {unread.length > 0 && <span className="bell-badge">{unread.length > 99 ? "99+" : unread.length}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="ჯავშნის SLA შეტყობინებები">
          <div className="bell-head">
            <div>
              <b>ჯავშნის SLA</b>
              <div className="small muted">აქტიური დარღვევა, 7 დღეზე მეტი</div>
            </div>
            <button className="btn sm ghost" disabled={busy || !unread.length} onClick={() => void mark(notices.map((item) => item.id))}>ყველას წაკითხვა</button>
          </div>
          <ul className="bell-list">
            {sales.loading && <li className="bell-status">იტვირთება…</li>}
            {!sales.loading && sales.error && (
              <li className="bell-error" role="alert">ჯავშნის მონაცემები ვერ ჩაიტვირთა. განაახლეთ გვერდი.</li>
            )}
            {!sales.loading && !sales.error && notices.map((item) => {
              const isRead = seen.has(item.id);
              return (
                <li key={item.id} className={isRead ? "read" : ""}>
                  <button
                    className="bell-jump"
                    onClick={() => { setOpen(false); go(`/sales/booking?sla=breach&deal=${item.id}`); }}
                  >
                    <b>{item.project} · {item.floor ? `სართ. ${item.floor}` : "სართ. —"} / {item.apartment ? `№ ${item.apartment}` : "№ —"}</b>
                    <span>{item.stageName} · {item.days} დღე · {item.manager}</span>
                  </button>
                  <button className="btn sm ghost" disabled={busy || isRead} onClick={() => void mark([item.id])}>{isRead ? "წაკითხულია" : "წაკითხვა"}</button>
                </li>
              );
            })}
            {!sales.loading && !sales.error && !notices.length && <li className="empty">აქტიური დარღვევა არ არის. ყველა ჯავშანი 7 დღეშია ან ნაკლებში.</li>}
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
