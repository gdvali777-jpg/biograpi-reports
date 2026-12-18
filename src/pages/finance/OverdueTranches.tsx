import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth";
import { Kpi, Loading } from "../../components/ui";
import { api } from "../../lib/api";
import { BRAND } from "../../lib/brand";
import { bitrixDealUrl } from "../../lib/contactDeals";
import { canExport } from "../../lib/domain";
import { amount2, count, dateKa } from "../../lib/financePayments";
import { downloadCsv } from "../../lib/format";
import {
  OVERDUE_STATUS_LABEL, byResponsible, overdueSummary, parseOverdue,
  type OverdueRow,
} from "../../lib/overdueTranches";

const usd = (x: number) => `$${amount2(x)}`;
const todayTbilisi = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);

export function OverdueTranchesReport() {
  const { profile } = useAuth();
  const [asOf, setAsOf] = useState(todayTbilisi());
  const [state, setState] = useState<{ loading: boolean; rows?: OverdueRow[]; asOf?: string; synced?: string | null; error?: string }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    api.financeOverdueTranches(asOf)
      .then((p) => { if (alive) setState({ loading: false, rows: parseOverdue(p), asOf: p.as_of, synced: p.synced_at }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : String(e) }); });
    return () => { alive = false; };
  }, [asOf, attempt]);

  const rows = state.rows ?? [];
  const sum = useMemo(() => overdueSummary(rows), [rows]);
  const people = useMemo(() => byResponsible(rows), [rows]);
  const exportOn = canExport(profile);

  const csv = () => downloadCsv(`overdue-first-tranches-${asOf}.csv`, [
    ["დილი", "ობიექტი/ბინა", "კლიენტი", "პასუხისმგებელი", "ვადა", "ვადაგადაცილება (დღე)", "გადასახდელი $", "გადახდილი $", "დავალიანება $", "ბოლო გადახდა", "სტატუსი"],
    ...rows.map((r) => [r.dealId, r.object, r.client ?? "", r.responsible, dateKa(r.due), r.days, r.payable, r.paid, r.debt, r.lastPay ? dateKa(r.lastPay) : "", OVERDUE_STATUS_LABEL[r.status]]),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ვადაგადაცილებული პირველი ტრანშები</h1>
          <p className="muted">
            {dateKa(state.asOf ?? asOf)}-ის მდგომარეობით · პირველი ტრანშის ვადა 2026 წელს · გაყიდვის 4 ეტაპი · USD
            {state.synced ? ` · განვადების გრაფიკი ${dateKa(state.synced.slice(0, 10))}` : ""}
          </p>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "center" }}>
          <label className="field small">მდგომარეობით{" "}
            <input className="input" type="date" value={asOf} max={todayTbilisi()} min="2026-01-02" onChange={(e) => e.target.value && setAsOf(e.target.value)} />
          </label>
          {exportOn && rows.length > 0 && <button className="btn sm" onClick={csv}>CSV</button>}
        </div>
      </div>

      {state.loading && <Loading />}
      {state.error && (
        <div className="empty">მონაცემი ვერ ჩაიტვირთა: {state.error} <button className="btn sm" onClick={() => setAttempt((x) => x + 1)}>თავიდან ცდა</button></div>
      )}
      {!state.loading && !state.error && !rows.length && <div className="empty">ამ თარიღისთვის ვადაგადაცილებული პირველი ტრანში არ არის.</div>}

      {!state.loading && rows.length > 0 && (
        <div className="stack">
          <div className="grid g4">
            <Kpi tone="accent" label="დილი" value={count(sum.deals)} foot="ვადაგადაცილებული პირველი ტრანშით" />
            <Kpi label="ჯამური დავალიანება, USD" value={<span style={{ whiteSpace: "nowrap", fontSize: "0.82em" }}>{usd(sum.debt)}</span>} foot={`გადასახდელი ${usd(sum.payable)} · გადახდილი ${usd(sum.paid)}`} />
            <Kpi label="გადაუხდელი" value={count(sum.unpaid.deals)} foot={`დავალიანება ${usd(sum.unpaid.debt)}`} />
            <Kpi label="ნაწილობრივ გადახდილი" value={count(sum.partial.deals)} foot={`დავალიანება ${usd(sum.partial.debt)}`} />
          </div>

          <h2>ვადაგადაცილებული დილები</h2>
          <div className="card table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>დილი</th><th>ობიექტი/ბინა</th><th>კლიენტი</th><th>პასუხისმგებელი</th><th>ვადა</th>
                  <th className="r">ვადაგადაცილება (დღე)</th><th className="r">გადასახდელი $</th><th className="r">გადახდილი $</th>
                  <th className="r">დავალიანება $</th><th>ბოლო გადახდა</th><th>სტატუსი</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.dealId}>
                    <td className="num"><a href={bitrixDealUrl("https://crm.biograpi.ge", r.dealId)} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>#{r.dealId}</a></td>
                    <td style={{ whiteSpace: "nowrap" }}>{r.object}</td>
                    <td>{r.client ?? <span className="muted">—</span>}</td>
                    <td>{r.responsible}</td>
                    <td className="num">{dateKa(r.due)}</td>
                    <td className="r num" style={{ fontWeight: 700 }}>{count(r.days)}</td>
                    <td className="r num">{amount2(r.payable)}</td>
                    <td className="r num">{amount2(r.paid)}</td>
                    <td className="r num" style={{ fontWeight: 700, color: BRAND.red }}>{amount2(r.debt)}</td>
                    <td className="num">{r.lastPay ? dateKa(r.lastPay) : "—"}</td>
                    <td><span className={`pill ${r.status === "unpaid" ? "bad" : "warn"}`}>{OVERDUE_STATUS_LABEL[r.status]}</span></td>
                  </tr>
                ))}
                <tr style={{ fontWeight: 700 }}>
                  <td colSpan={6}>სულ · {count(sum.deals)} დილი</td>
                  <td className="r num">{amount2(sum.payable)}</td><td className="r num">{amount2(sum.paid)}</td><td className="r num">{amount2(sum.debt)}</td>
                  <td colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>

          <h2>პასუხისმგებელი პირების მიხედვით</h2>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
            {people.map((p) => (
              <div key={p.name} className="card" style={{ borderLeft: `4px solid ${BRAND.red}`, borderRadius: 0, padding: "14px 16px" }}>
                <div style={{ fontWeight: 700 }}>{p.name}</div>
                <div>{count(p.deals)} დილი · <b style={{ color: BRAND.red }}>{usd(p.debt)}</b></div>
                <div className="small muted">დავალიანების {(p.share * 100).toFixed(1)}%</div>
              </div>
            ))}
          </div>

          <details className="card">
            <summary><h3 style={{ display: "inline" }}>წესები</h3></summary>
            <ol>
              <li>გრაფიკი: Bitrix-ის სია 18 „განვადება“. პირველი ტრანში = „პირველადი შენატანი“ / „პირველი გადახდა“; თუ არ აქვს — „რესტრუქტურიზაცია“ + განვადების 1-ლი გადახდა; თუ არც ეს — 1-ლი გადახდა. ვადა = ამ სტრიქონების ბოლო თარიღი, გადასახდელი = მათი ჯამი (USD).</li>
              <li>გადახდილი: სია 19 „ჩარიცხვები“ — დილზე გატარებული ყველა ჩარიცხვა (2025-დან) არჩეულ თარიღამდე, დაბრუნებების გარეშე. ბოლო გადახდა — მათგან ბოლოს თარიღი.</li>
              <li>რეპორტში: პირველი ტრანშის ვადა 2026 წელს და არჩეულ თარიღამდე, გარიგება შექმნილია 2025-დან (ჩარიცხვები 2025-დან გვაქვს, ძველ დილებზე გადახდილი სრული არ იქნებოდა) და ახლა გაყიდვის 4 ეტაპიდან ერთზეა (დახარვეზებული, გადასამოწმებელი, გადამოწმებული/პირველი ტრანში, დასრულება).</li>
              <li>მცირე ნაშთი გადახდილად ითვლება: დავალიანება უნდა იყოს 100 $-ზე მეტი და პირველი ტრანშის 1%-ზე მეტი (ლარის კურსისა და ბანკის საკომისიოს სხვაობა).</li>
              <li>სტატუსი: „გადაუხდელი“ — გადახდილი 0; „ნაწილობრივ“ — რაღაც გადახდილია. ვადაგადაცილება = არჩეული თარიღი − ვადა (დღე).</li>
              <li>მონაცემი სინქრონიზდება დღეში ერთხელ, მხოლოდ კითხვით; CRM-ში არაფერი იცვლება. კლიენტის სახელი ჩანს „პერსონალური მონაცემების“ უფლებით.</li>
            </ol>
          </details>
        </div>
      )}
    </>
  );
}
