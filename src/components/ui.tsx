import { ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";

export function Spinner() { return <div className="spinner" aria-label="იტვირთება" />; }
export function Loading({ text = "იტვირთება…" }: { text?: string }) {
  return <div className="center-page"><div className="row"><Spinner /><span className="muted">{text}</span></div></div>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={value === k} className={`tab ${value === k ? "active" : ""}`} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  );
}

export function Kpi({ label, value, foot, tone }: { label: string; value: ReactNode; foot?: ReactNode; tone?: "accent" | "dark" }) {
  return (
    <div className={`kpi ${tone ?? ""}`}>
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
      {foot && <div className="foot">{foot}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, actions, wide }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="overlay center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
        {actions && <div className="actions">{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer" role="dialog">{children}</div>
    </div>
  );
}

export function Alert({ kind = "info", children }: { kind?: "err" | "ok" | "info"; children: ReactNode }) {
  return <div className={`alert ${kind}`}>{children}</div>;
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, set] = useState<{ loading: boolean; data?: T; error?: string }>({ loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    // ხელახალ ჩატვირთვაზე ძველი შეცდომა არ რჩება (data რჩება, რომ ეკრანი არ ციმციმებდეს).
    set((s) => ({ loading: true, data: s.data }));
    fn().then((data) => alive && set({ loading: false, data })).catch((e) => alive && set({ loading: false, error: e.message ?? String(e) }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...state, reload: () => setN((x) => x + 1) };
}

export type SortState = { key: string; dir: 1 | -1 };
export function SortTh({ k, label, sort, setSort, right }: { k: string; label: string; sort: SortState; setSort: (s: SortState) => void; right?: boolean }) {
  const on = sort.key === k;
  return (
    <th className={`sortable ${right ? "r" : ""}`} onClick={() => setSort({ key: k, dir: on ? (sort.dir === 1 ? -1 : 1) : -1 })} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      {label}{on ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
    </th>
  );
}
export function sortRows<T>(rows: T[], sort: SortState, get: (r: T, k: string) => unknown): T[] {
  return [...rows].sort((a, b) => {
    const x = get(a, sort.key), y = get(b, sort.key);
    if (x === y) return 0;
    if (x === null || x === undefined || x === "") return 1;
    if (y === null || y === undefined || y === "") return -1;
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "ka")) * sort.dir;
  });
}
