import { useMemo, useState } from "react";
import { useSales } from "./common";
import { EnrichedDeal } from "../../lib/metrics";
import { fmtWork, toWorkDays } from "../../lib/worktime";
import { downloadCsv, fmtDate, fmtMoney, fmtNum } from "../../lib/format";
import { GROUP_LABEL } from "../../lib/types";
import { SortState, SortTh, sortRows } from "../../components/ui";

const PAGE = 50;

const get = (d: EnrichedDeal, k: string): unknown => {
  switch (k) {
    case "area": return d.apt.area;
    case "sqm": return d.apt.priceSqm;
    case "total": return d.apt.total;
    default: return (d as any)[k];
  }
};

export function DealsTable() {
  const { deals, cal, openDeal } = useSales();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "createdMs", dir: -1 });
  const [page, setPage] = useState(0);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const f = s ? deals.filter((d) => [d.id, d.title, d.contact_name, d.apartment_no, d.comments, d.responsible, d.project].some((x) => String(x ?? "").toLowerCase().includes(s))) : deals;
    return sortRows(f, sort, get);
  }, [deals, q, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice(page * PAGE, page * PAGE + PAGE);
  const s = (k: string, label: string, right?: boolean) => <SortTh k={k} label={label} sort={sort} setSort={(x) => { setSort(x); setPage(0); }} right={right} />;

  function exportCsv() {
    const d = (m: number | null) => (m === null ? "" : (toWorkDays(m, cal) ?? 0).toFixed(2));
    downloadCsv("garigebebi.csv", [
      ["ID", "სახელი", "შექმნის თარიღი", "ეტაპი", "ჯგუფი", "წყარო", "რა არხით გაიგო", "პასუხისმგებელი", "პროექტი", "ბლოკი", "სართული", "ბინის №", "ტიპი", "ფართი მ²", "ფასი 1 მ²", "ჯამური ფასი", "ვალუტა", "Lead Time (სამ. დღე)", "Cycle Time (სამ. დღე)", "ღიაა", "კონტაქტი", "კომენტარი"],
      ...rows.map((x) => [x.id, x.title, fmtDate(x.date_create), x.stageName, GROUP_LABEL[x.grp], x.source, x.channelLabel, x.responsible, x.project, x.block, x.floor, x.apartment_no, x.apt_type, x.apt.area, x.apt.priceSqm, x.apt.total, x.currency, d(x.leadMin), d(x.cycleMin), x.outcome === "open" ? "კი" : "", x.contact_name, x.comments]),
    ]);
  }

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input grow" style={{ flex: "1 1 260px" }} placeholder="ძებნა: ID, კონტაქტი, ბინის №, კომენტარი…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        <span className="muted small">{rows.length} გარიგება</span>
        <button className="btn sm" onClick={exportCsv}>CSV ექსპორტი</button>
      </div>
      <div className="table-wrap" style={{ maxHeight: "70vh" }}>
        <table className="t">
          <thead><tr>
            {s("id", "ID")}{s("createdMs", "შექმნა")}{s("stageName", "ეტაპი")}{s("source", "წყარო")}{s("channelLabel", "არხი")}
            {s("responsible", "პასუხისმგებელი")}{s("project", "პროექტი")}{s("apartment_no", "ბინა")}{s("area", "მ²", true)}{s("sqm", "ფასი/მ²", true)}{s("total", "ჯამი", true)}
            {s("leadMin", "Lead Time", true)}{s("cycleMin", "Cycle Time", true)}<th>კომენტარი</th>
          </tr></thead>
          <tbody>
            {view.map((d) => (
              <tr key={d.id} className="click" onClick={() => openDeal(d.id)}>
                <td className="num">{d.id}</td>
                <td className="num">{fmtDate(d.date_create)}</td>
                <td><span className={`pill g-${d.grp}`} title={GROUP_LABEL[d.grp]}>{d.stageName}</span></td>
                <td className="clip" style={{ maxWidth: 160 }}>{d.source}</td>
                <td className="clip" style={{ maxWidth: 150 }}>{d.channelLabel}</td>
                <td>{d.responsible}</td>
                <td>{d.project}</td>
                <td className="num">{[d.block && `ბ${d.block}`, d.floor && `ს${d.floor}`, d.apartment_no && `№${d.apartment_no}`].filter(Boolean).join(" · ") || "—"}</td>
                <td className="r">{fmtNum(d.apt.area, 1)}</td>
                <td className="r">{fmtNum(d.apt.priceSqm)}</td>
                <td className="r">{fmtMoney(d.apt.total, d.currency ?? "USD")}</td>
                <td className="r">{fmtWork(d.leadMin, cal, true)}{d.outcome === "open" && <span className="muted" title="ღიაა — დღემდე"> ⋯</span>}</td>
                <td className="r">{fmtWork(d.cycleMin, cal, true)}</td>
                <td className="clip muted">{d.comments ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!view.length && <div className="empty">გარიგება ვერ მოიძებნა</div>}
      </div>
      <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
        <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>←</button>
        <span className="small muted num">{page + 1} / {pages}</span>
        <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>→</button>
      </div>
    </div>
  );
}
