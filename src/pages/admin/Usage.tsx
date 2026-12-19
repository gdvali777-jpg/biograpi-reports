import { useState } from "react";
import { Alert, Loading, useAsync } from "../../components/ui";
import { api } from "../../lib/api";
import { fmtDateTime } from "../../lib/format";
import { usageLabel } from "../../lib/reportUsage";

const PERIODS: [number, string][] = [[7, "7 დღე"], [30, "30 დღე"], [90, "90 დღე"]];

/** რომელ რეპორტს ხსნიან და ვინ — მხოლოდ გვერდი და დრო, 10 წუთში ერთხელ ერთ მომხმარებელზე. */
export function UsageAdmin() {
  const [days, setDays] = useState(30);
  const res = useAsync(() => api.reportUsage(days), [days]);
  const p = res.data;
  const unused = (p?.by_user ?? []).filter((u) => u.active && u.views === 0);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="filters" role="group" aria-label="პერიოდი">
        <select className="input" aria-label="პერიოდი" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ maxWidth: 160 }}>
          {PERIODS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
        </select>
        <span className="small muted">
          ითვლება რეპორტის გახსნა (ერთი და იგივე გვერდი ერთ მომხმარებელზე 10 წუთში ერთხელ). ფილტრები და მონაცემები არ ინახება.
          {p?.since ? ` აღრიცხვა დაიწყო ${fmtDateTime(p.since)}.` : ""}
        </span>
      </div>

      {res.error && !res.loading ? <Alert kind="err">ჩატვირთვა ვერ მოხერხდა: {res.error}</Alert> : !p ? <Loading /> : (
        <>
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>რეპორტები</h3>
            {p.by_path.length === 0 ? <p className="empty">ამ პერიოდში ჩანაწერი ჯერ არ არის.</p> : (
              <table className="t">
                <thead><tr><th>რეპორტი</th><th className="r">გახსნა</th><th className="r">მომხმარებელი</th><th>ბოლოს</th></tr></thead>
                <tbody>{p.by_path.map((r) => (
                  <tr key={r.path}><td>{usageLabel(r.path)}</td><td className="r">{r.views}</td><td className="r">{r.users}</td><td className="small">{r.last ? fmtDateTime(r.last) : ""}</td></tr>
                ))}</tbody>
              </table>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginBottom: 10 }}>მომხმარებლები</h3>
            {unused.length > 0 && <p className="small muted" style={{ marginBottom: 8 }}>ამ პერიოდში რეპორტი არ გაუხსნია: {unused.length} აქტიურ მომხმარებელს.</p>}
            <table className="t">
              <thead><tr><th>მომხმარებელი</th><th className="r">გახსნა</th><th>ყველაზე ხშირად</th><th>ბოლოს</th></tr></thead>
              <tbody>{p.by_user.map((u) => (
                <tr key={u.user_id} style={u.active ? undefined : { opacity: 0.55 }}>
                  <td>{u.name}{u.active ? "" : " (გათიშული)"}</td><td className="r">{u.views}</td>
                  <td className="small">{u.top ? usageLabel(u.top) : "—"}</td><td className="small">{u.last ? fmtDateTime(u.last) : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
