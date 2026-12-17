import { useMemo, useState } from "react";
import { useSales } from "./common";
import { EnrichedDeal } from "../../lib/metrics";
import { fmtWork, toWorkDays } from "../../lib/worktime";
import { downloadCsv, fmtDate, fmtDateTime } from "../../lib/format";
import { DealTask } from "../../lib/types";
import { SortState, SortTh, sortRows } from "../../components/ui";
import { useAuth } from "../../auth";
import { canExport, canViewPii } from "../../lib/domain";

const PAGE = 50;
const DAY = 864e5;

type SlaState = "ok" | "late" | "overdue" | "running" | "none";
const SLA_LABEL: Record<SlaState, string> = { ok: "კი", late: "არა", overdue: "არა (ვადაგადაცილებული)", running: "მიმდინარე", none: "—" };
const SLA_CLASS: Record<SlaState, string> = { ok: "pill ok", late: "pill bad", overdue: "pill bad", running: "pill", none: "muted" };

type Row = EnrichedDeal & {
  task: DealTask | null;
  taskRegMs: number | null;
  taskDueMs: number | null;
  sla: SlaState;
  agingMs: number;
  contactSeq: number;          // კონტაქტის რამდენი გარიგებაა (1 = პირველი)
  contactPrev: EnrichedDeal[]; // იგივე კონტაქტის წინა გარიგებები
};

function slaOf(t: DealTask | null, now: number): SlaState {
  if (!t || !t.deadline) return "none";
  const due = Date.parse(t.deadline);
  if (t.closed_at) return Date.parse(t.closed_at) <= due ? "ok" : "late";
  return now > due ? "overdue" : "running";
}

const fmtAging = (ms: number) => {
  const d = Math.floor(ms / DAY);
  return d >= 1 ? `${d} დღე` : `${Math.max(0, Math.floor(ms / 36e5))} სთ`;
};

export function SalesReport() {
  const { deals, all, data, cal, openDeal } = useSales();
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "createdMs", dir: -1 });
  const [page, setPage] = useState(0);

  // გარიგება → 24 სთ ტასკი (თუ რამდენიმეა — პირველი)
  const taskBy = useMemo(() => {
    const m = new Map<number, DealTask>();
    for (const t of data.tasks ?? []) {
      if (t.kind !== "24h") continue;
      const p = m.get(t.deal_id);
      if (!p || (t.created_at ?? "") < (p.created_at ?? "")) m.set(t.deal_id, t);
    }
    return m;
  }, [data.tasks]);

  // კონტაქტის გატრეკვა: იგივე კონტაქტის ყველა გარიგება (დათრეშულის ჩათვლით), შექმნის მიხედვით
  const byContact = useMemo(() => {
    const m = new Map<number, EnrichedDeal[]>();
    for (const d of all) {
      if (!d.contact_id) continue;
      const a = m.get(d.contact_id);
      if (a) a.push(d); else m.set(d.contact_id, [d]);
    }
    for (const a of m.values()) a.sort((x, y) => x.createdMs - y.createdMs || x.id - y.id);
    return m;
  }, [all]);

  const rowsAll: Row[] = useMemo(() => {
    const now = Date.now();
    return deals.map((d) => {
      const task = taskBy.get(d.id) ?? null;
      const list = d.contact_id ? byContact.get(d.contact_id) ?? [d] : [d];
      const idx = list.findIndex((x) => x.id === d.id);
      return {
        ...d,
        // prototype getter-ები spread-ით არ კოპირდება — ცალკე
        leadMin: d.leadMin, cycleMin: d.cycleMin, closedAt: d.closedAt, cycleStart: d.cycleStart, maxRank: d.maxRank, segments: d.segments,
        task,
        taskRegMs: task?.created_at ? Date.parse(task.created_at) : null,
        taskDueMs: task?.deadline ? Date.parse(task.deadline) : null,
        sla: slaOf(task, now),
        agingMs: (d.closedAt ?? now) - d.createdMs,
        contactSeq: idx + 1,
        contactPrev: list.slice(0, Math.max(0, idx)),
      };
    });
  }, [deals, taskBy, byContact]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const seePii = canViewPii(profile);
    const f = s ? rowsAll.filter((d) => [d.id, d.title, seePii ? d.contact_name : "", d.responsible, d.project].some((x) => String(x ?? "").toLowerCase().includes(s))) : rowsAll;
    return sortRows(f, sort, (r, k) => (k === "sla" ? r.sla : (r as any)[k]));
  }, [rowsAll, q, sort, profile]);

  const withTask = rowsAll.filter((r) => r.sla !== "none");
  const decided = withTask.filter((r) => r.sla === "ok" || r.sla === "late" || r.sla === "overdue");
  const ok = decided.filter((r) => r.sla === "ok").length;

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice(page * PAGE, page * PAGE + PAGE);
  const s = (k: string, label: string, right?: boolean) => <SortTh k={k} label={label} sort={sort} setSort={(x) => { setSort(x); setPage(0); }} right={right} />;

  function exportCsv() {
    const wd = (m: number | null) => (m === null ? "" : (toWorkDays(m, cal) ?? 0).toFixed(2));
    downloadCsv("sales-report.csv", [
      ["პასუხისმგებელი პირი", "გარიგება", "გარიგების ID", "პროექტი", "შექმნის თარიღი", "Lead Time (სამ. დღე)", "Task Reg. Time", "Task Due Date", "24 სთ ჩაჯდა თუ არა", "Cycle Time (სამ. დღე)", "Aging (დღე)", "კონტაქტის გარიგება №", "წინა გარიგებები"],
      ...rows.map((r) => [r.responsible, r.title, r.id, r.project, fmtDateTime(r.date_create), wd(r.leadMin), r.task?.created_at ? fmtDateTime(r.task.created_at) : "", r.task?.deadline ? fmtDateTime(r.task.deadline) : "",
        SLA_LABEL[r.sla], wd(r.cycleMin), (r.agingMs / DAY).toFixed(1), r.contactSeq, r.contactPrev.map((p) => `#${p.id} (${p.stageName})`).join("; ")]),
    ]);
  }

  return (
    <div className="card">
      <h3>24 საათის დავალებები</h3>
      <div className="sub">ახალ გარიგებაზე Bitrix-ის „24 სთ“ ტასკი დროულად დაიხურა თუ არა</div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input grow" style={{ flex: "1 1 260px" }} placeholder="ძებნა: ID, გარიგება, კონტაქტი, პასუხისმგებელი…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        <span className="muted small">
          {rows.length} გარიგება · 24 სთ ჩაჯდა: {decided.length ? `${ok} / ${decided.length} (${Math.round((ok / decided.length) * 100)}%)` : "—"}
          {withTask.length < rowsAll.length ? ` · ${rowsAll.length - withTask.length} გარიგებაზე 24 სთ ტასკი არ არის` : ""}
        </span>
        {canExport(profile) && <button className="btn sm" onClick={exportCsv}>CSV ექსპორტი</button>}
      </div>
      <div className="table-wrap" style={{ maxHeight: "70vh" }}>
        <table className="t">
          <thead><tr>
            {s("responsible", "პასუხისმგებელი პირი")}{s("title", "გარიგება")}{s("project", "პროექტი")}{s("createdMs", "შექმნის თარიღი")}
            {s("leadMin", "Lead Time", true)}{s("taskRegMs", "Task Reg. Time")}{s("taskDueMs", "Task Due Date")}{s("sla", "24 სთ ჩაჯდა თუ არა")}
            {s("cycleMin", "Cycle Time", true)}{s("agingMs", "Aging", true)}
          </tr></thead>
          <tbody>
            {view.map((r) => (
              <tr key={r.id} className="click" onClick={() => openDeal(r.id)}>
                <td>{r.responsible}</td>
                <td>
                  <div>{r.title} <span className="muted small">#{r.id}</span></div>
                  {r.contactSeq > 1 && (
                    <div className="small muted" title={r.contactPrev.map((p) => `#${p.id} · ${fmtDate(p.date_create)} · ${p.stageName}`).join("\n")}>
                      კონტაქტის {r.contactSeq}-ე გარიგება · წინა: {r.contactPrev.slice(-2).map((p) => `#${p.id} (${p.stageName})`).join(", ")}
                    </div>
                  )}
                </td>
                <td>{r.project}</td>
                <td className="num">{fmtDateTime(r.date_create)}</td>
                <td className="num r">{r.leadMin === null ? "—" : fmtWork(r.leadMin, cal, true)}{r.leadOpen && r.leadMin !== null ? <span className="muted small"> (ღია)</span> : null}</td>
                <td className="num">{r.task?.created_at ? fmtDateTime(r.task.created_at) : "—"}</td>
                <td className="num">{r.task?.deadline ? fmtDateTime(r.task.deadline) : "—"}</td>
                <td><span className={SLA_CLASS[r.sla]}>{SLA_LABEL[r.sla]}</span></td>
                <td className="num r">{r.cycleMin === null ? "—" : fmtWork(r.cycleMin, cal, true)}{r.cycleOpen && r.cycleMin !== null ? <span className="muted small"> (ღია)</span> : null}</td>
                <td className="num r">{fmtAging(r.agingMs)}{r.outcome === "open" ? <span className="muted small"> (ცოცხალია)</span> : null}</td>
              </tr>
            ))}
            {!view.length && <tr><td colSpan={10} className="empty">შერჩეულ პერიოდში გარიგება არ არის</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
          <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ წინა</button>
          <span className="small muted">{page + 1} / {pages}</span>
          <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>შემდეგი ›</button>
        </div>
      )}
      <p className="small muted" style={{ marginTop: 12 }}>
        Lead Time — შექმნიდან „გადასამოწმებელ ხელშეკრულებამდე“, Cycle Time — აქტიური ეტაპიდან „გადასამოწმებელ ხელშეკრულებამდე“ (სამუშაო დრო). Task — „24 სთ“ ტასკი, რომელსაც Bitrix-ი ახალ გარიგებაზე ქმნის;
        „ჩაჯდა“ = ტასკი ვადამდე დაიხურა. Aging — შექმნიდან დღემდე (ან დახურვამდე), კალენდარული დღეები.
      </p>
    </div>
  );
}
