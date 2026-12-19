import { Alert, Loading, useAsync } from "../../components/ui";
import { api } from "../../lib/api";
import { downloadCsv, fmtDateTime } from "../../lib/format";
import { AUDIT_ACTION_LABEL, auditChange, auditCsvRows } from "../../lib/adminAudit";

/** ადმინის ქმედებების ჟურნალი: მხოლოდ ემატება, ვერავინ ცვლის ან შლის. */
export function AuditAdmin() {
  const res = useAsync(() => api.adminAudit(), []);
  const rows = res.data ?? [];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row">
        <p className="muted small" style={{ margin: 0 }}>ვინ, როდის და რა შეცვალა მომხმარებლებში: მოწვევა, წვდომა, გათიშვა, პაროლის დაყენება, წაშლა. ჩანაწერი მხოლოდ ემატება — მისი შეცვლა ან წაშლა შეუძლებელია. პაროლი და ბმული არ იწერება.</p>
        <span className="spacer" />
        <button className="btn sm" disabled={!rows.length} onClick={() => downloadCsv(`admin-audit-${new Date().toISOString().slice(0, 10)}.csv`, auditCsvRows(rows))}>CSV ექსპორტი</button>
      </div>
      {res.error && !res.loading ? <Alert kind="err">ჩატვირთვა ვერ მოხერხდა: {res.error}</Alert> : res.loading && !res.data ? <Loading /> : (
        <div className="card" style={{ padding: 8 }}>
          {rows.length === 0 ? <p className="empty">ჩანაწერი ჯერ არ არის. ჟურნალი 19.12.2026-დან იწერება.</p> : (
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>დრო</th><th>ვინ</th><th>ქმედება</th><th>ვის</th><th>ცვლილება</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id}>
                    <td className="small" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(r.at)}</td>
                    <td className="small">{r.actor_email ?? "—"}</td>
                    <td>{AUDIT_ACTION_LABEL[r.action] ?? r.action}</td>
                    <td className="small">{r.target_email ?? "—"}</td>
                    <td className="small">{auditChange(r) || "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
