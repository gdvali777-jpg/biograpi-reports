import { useEffect, useState } from "react";
import { useAuth } from "../../auth";
import { api } from "../../lib/api";
import { canExport } from "../../lib/domain";
import { downloadCsv, downloadExcel, fmtDate, fmtNum } from "../../lib/format";
import { bitrixDealUrl } from "../../lib/contactDeals";
import { COLD_LEADS_PAGE, coldContactLabel, coldLeadsCsv, type ColdLeadRow } from "../../lib/coldLeads";
import { Alert, Loading, useAsync } from "../../components/ui";

type Props = { portal?: string };

/** Cold Leads — 2023 წლიდან გაყიდვების მილსადენის ყველა გარიგება, 10 სვეტით. გვერდები სერვერზეა. */
export function ColdLeads({ portal = "https://crm.biograpi.ge" }: Props) {
  const { profile } = useAuth();
  const [project, setProject] = useState("");
  const [stage, setStage] = useState("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => { setQ(qInput.trim()); setPage(0); }, 350); return () => clearTimeout(t); }, [qInput]);

  const query = { limit: COLD_LEADS_PAGE, offset: page * COLD_LEADS_PAGE, project, stage, q };
  const res = useAsync(() => api.coldLeadsReport(query), [project, stage, q, page]);
  const report = res.data;
  const pii = report?.meta.can_view_pii === true;
  const total = report?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / COLD_LEADS_PAGE));

  /** ექსპორტი: ფილტრით მოხვედრილი ყველა სტრიქონი, სერვერიდან 1000-იანი ნაწილებით. PII-ს სერვერი უკვე ფარავს. */
  async function exportAll(kind: "csv" | "excel") {
    const rows: ColdLeadRow[] = [];
    try {
      for (let offset = 0; offset < total; offset += 1000) {
        setExporting(`${fmtNum(offset)} / ${fmtNum(total)}`);
        const part = await api.coldLeadsReport({ limit: 1000, offset, project, stage, q });
        rows.push(...part.rows);
        if (part.rows.length < 1000) break;
      }
      const name = `cold-leads-${new Date().toISOString().slice(0, 10)}`;
      if (kind === "csv") downloadCsv(`${name}.csv`, coldLeadsCsv(rows, pii));
      else downloadExcel(`${name}.xls`, coldLeadsCsv(rows, pii), "Cold Leads");
    } finally {
      setExporting(null);
    }
  }

  const anyFilter = project || stage || qInput;

  return (
    <section className="card stack" aria-label="Cold Leads">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>Cold Leads</h2>
          <p className="muted small" style={{ margin: "4px 0 0" }}>
            გაყიდვების მილსადენის ყველა გარიგება, შექმნილი {report ? fmtDate(report.meta.since) : "01.01.2023"}-დან · ახლები ზემოთ
          </p>
        </div>
        {canExport(profile) && report && (
          <div className="row" style={{ gap: 8 }}>
            {exporting && <span className="small muted num">ექსპორტი… {exporting}</span>}
            <button type="button" className="btn sm" onClick={() => exportAll("csv")} disabled={!total || !!exporting}>CSV ექსპორტი</button>
            <button type="button" className="btn sm" onClick={() => exportAll("excel")} disabled={!total || !!exporting}>Excel</button>
          </div>
        )}
      </div>

      <div className="filters" role="search">
        <input className="input grow" style={{ flex: "1 1 260px" }} aria-label="ძებნა"
          placeholder={pii ? "ძებნა: ID, სახელწოდება, კონტაქტი, ტელეფონი, ელფოსტა…" : "ძებნა: ID, სახელწოდება…"}
          value={qInput} onChange={(e) => setQInput(e.target.value)} />
        <select className="input" aria-label="პროექტი" value={project} onChange={(e) => { setProject(e.target.value); setPage(0); }} style={{ maxWidth: 210 }}>
          <option value="">პროექტი: ყველა</option>
          {(report?.meta.projects ?? []).map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="input" aria-label="ეტაპი" value={stage} onChange={(e) => { setStage(e.target.value); setPage(0); }} style={{ maxWidth: 230 }}>
          <option value="">ეტაპი: ყველა</option>
          {(report?.meta.stages ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({fmtNum(s.count)})</option>)}
        </select>
        {anyFilter && <button type="button" className="btn ghost sm" onClick={() => { setProject(""); setStage(""); setQInput(""); setQ(""); setPage(0); }}>გასუფთავება ✕</button>}
        <span className="small muted" style={{ marginLeft: "auto" }}>{fmtNum(total)} გარიგება{report && total !== report.meta.total_base ? ` / ${fmtNum(report.meta.total_base)}` : ""}</span>
      </div>

      {res.error && !res.loading ? (
        <Alert kind="err">რეპორტის ჩატვირთვა ვერ მოხერხდა: {res.error} <button type="button" className="btn sm" onClick={res.reload}>თავიდან ცდა</button></Alert>
      ) : !report ? (
        <Loading text="Cold Leads იტვირთება…" />
      ) : (
        <>
          {!pii && <p className="small muted" style={{ margin: 0 }}>კონტაქტის სახელი, ტელეფონი და ელფოსტა ჩანს მხოლოდ პერსონალურ მონაცემებზე წვდომით.</p>}
          <div className="table-wrap" style={{ maxHeight: "70vh", opacity: res.loading ? 0.6 : 1 }}>
            <table className="t">
              <thead><tr>
                <th>გარიგება</th><th>კონტაქტი</th><th>პროექტი</th><th>Junk status comment</th><th>Comment for sales managers</th>
                <th>კომენტარი</th><th>Contact: სამსახურის ტელეფონი</th><th>Contact: Work E-mail</th><th>ეტაპი</th><th>დაჯანქვის ეტაპი</th>
              </tr></thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.deal_id}>
                    <td style={{ minWidth: 180 }}>
                      <a href={bitrixDealUrl(portal, r.deal_id)} target="_blank" rel="noopener noreferrer">{r.title ?? `#${r.deal_id}`}</a>
                      <div className="small muted num">#{r.deal_id} · {fmtDate(r.date_create)}</div>
                    </td>
                    <td>{coldContactLabel(r, pii)}</td>
                    <td>{r.project ?? "—"}</td>
                    <td className="clip" style={{ maxWidth: 220 }} title={r.junk_comment ?? ""}>{r.junk_comment ?? ""}</td>
                    <td className="clip" style={{ maxWidth: 220 }} title={r.manager_comment ?? ""}>{r.manager_comment ?? ""}</td>
                    <td className="clip muted" style={{ maxWidth: 220 }} title={r.comment ?? ""}>{r.comment ?? ""}</td>
                    <td className="num">{pii ? r.work_phone ?? "" : "—"}</td>
                    <td>{pii ? r.work_email ?? "" : "—"}</td>
                    <td>{r.stage ?? "—"}</td>
                    <td>{r.junk_stage ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!report.rows.length && <div className="empty">გარიგება ვერ მოიძებნა</div>}
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button className="btn sm" disabled={page === 0 || res.loading} onClick={() => setPage(page - 1)} aria-label="წინა გვერდი">←</button>
            <span className="small muted num">{page + 1} / {pages}</span>
            <button className="btn sm" disabled={page >= pages - 1 || res.loading} onClick={() => setPage(page + 1)} aria-label="შემდეგი გვერდი">→</button>
          </div>
        </>
      )}
    </section>
  );
}
