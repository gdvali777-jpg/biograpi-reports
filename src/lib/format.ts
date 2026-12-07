// თბილისის დრო (UTC+4, ზაფხულის დროის გარეშე) — ფორმატი დდ.თთ.წწწწ, ბრაუზერის ენისგან დამოუკიდებლად
const tb = (iso: string | number) => new Date(new Date(iso).getTime() + 4 * 3600_000).toISOString();
export const fmtDate = (iso?: string | number | null) => {
  if (!iso) return "—";
  const s = tb(iso);
  return `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
};
/** "YYYY-MM-DD" (უკვე თბილისის დღე) → დდ.თთ.წწწწ */
export const fmtDay = (d?: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "—");
export const fmtDateTime = (iso?: string | number | null) => (iso ? `${fmtDate(iso)} ${tb(iso).slice(11, 16)}` : "—");
export const fmtNum = (n?: number | null, d = 0) =>
  n === null || n === undefined || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 }).replace(/,/g, " ");
export const fmtMoney = (n?: number | null, cur = "USD") => (n === null || n === undefined || !n ? "—" : `${fmtNum(n)} ${cur === "USD" ? "$" : cur === "GEL" ? "₾" : cur ?? ""}`.trim());
export const fmtPct = (x: number | null | undefined, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? "—" : `${(x * 100).toFixed(d)}%`);
export const pct = (a: number, b: number) => (b ? a / b : null);

/** YYYY-MM-DD თბილისის დროით */
export const localDay = (ms: number) => new Date(ms + 4 * 3600_000).toISOString().slice(0, 10);

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + rows.map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
