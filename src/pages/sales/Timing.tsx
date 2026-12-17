import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSales, ChartTip, axisProps, SERIES } from "./common";
import { avg, groupBy, inScope, median, stageStats, TimingScope } from "../../lib/metrics";
import { fmtWork, toWorkDays } from "../../lib/worktime";
import { downloadCsv } from "../../lib/format";
import { GROUP_LABEL } from "../../lib/types";
import { Kpi, SortState, SortTh, Tabs, sortRows } from "../../components/ui";
import { SalesReport } from "./SalesReport";
import { canExport } from "../../lib/domain";
import { useAuth } from "../../auth";

type Dim = "project" | "responsible" | "source" | "sourceGroup";

export function Timing() {
  const { deals, cal, data } = useSales();
  const { profile } = useAuth();
  const [scope, setScope] = useState<TimingScope>("won");
  const [dim, setDim] = useState<Dim>("project");
  const [sort, setSort] = useState<SortState>({ key: "n", dir: -1 });
  const [openSeg, setOpenSeg] = useState(false);

  const scoped = deals.filter((d) => inScope(d, scope));
  const leads = scoped.map((d) => d.leadMin!).filter((x) => x !== null);
  const cycles = scoped.map((d) => d.cycleMin).filter((x): x is number => x !== null);

  const stages = useMemo(() => stageStats(deals, data.stages, openSeg), [deals, data.stages, openSeg]);
  const chart = stages.filter((s) => s.grp !== "lost").map((s) => ({ stage: s.stage, median: toWorkDays(s.median, cal), avg: toWorkDays(s.avg, cal), count: s.count }));

  const rows = useMemo(() => [...groupBy(scoped, (d) => (d as any)[dim])].map(([key, xs]) => {
    const l = xs.map((d) => d.leadMin!).filter((x) => x !== null);
    const c = xs.map((d) => d.cycleMin).filter((x): x is number => x !== null);
    return { key, n: xs.length, la: avg(l), lm: median(l), ca: avg(c), cm: median(c) };
  }), [scoped, dim]);
  const sorted = sortRows(rows, sort, (r: any, k) => r[k]);
  const days = (m: number | null) => (m === null ? "" : (toWorkDays(m, cal) ?? 0).toFixed(2));

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card" style={{ background: "var(--bl-warm-50)" }}>
        <div className="grid g2" style={{ gap: 20 }}>
          <div><h4>Lead Time</h4><p className="muted small" style={{ margin: "4px 0 0" }}>გარიგების <b>შექმნიდან</b> „გადასამოწმებელ ხელშეკრულებაზე“ პირველად გადასვლამდე (თუ ეს ეტაპი გამოტოვა — პირველ კონტრაქტის ეტაპამდე), ან წაგების ეტაპამდე. ღია გარიგებისთვის — დღემდე.</p></div>
          <div><h4>Cycle Time</h4><p className="muted small" style={{ margin: "4px 0 0" }}>სამუშაოს <b>დაწყებიდან</b> — „{GROUP_LABEL[data.settings.cycle_start_group]}“ ჯგუფის ეტაპზე პირველად გადასვლიდან — „გადასამოწმებელ ხელშეკრულებამდე“ (ან წაგებამდე). ითვლება მხოლოდ სამუშაო დრო: ორშ–პარ {data.settings.work_schedule.start}–{data.settings.work_schedule.end}{data.holidays.length ? `, ${data.holidays.length} დასვენების დღის გამოკლებით` : ""}. 1 დღე = {cal.dayMinutes / 60} სთ.</p></div>
        </div>
      </div>

      <div className="row">
        <Tabs<TimingScope> value={scope} onChange={setScope} items={[["won", "კონტრაქტამდე მისული"], ["closed", "ყველა დახურული"], ["all", "ღიების ჩათვლით"]]} />
      </div>

      <div className="grid g4">
        <Kpi tone="dark" label="Lead Time — მედიანა" value={fmtWork(median(leads), cal, true)} foot={`${leads.length} გარიგება`} />
        <Kpi label="Lead Time — საშუალო" value={fmtWork(avg(leads), cal, true)} />
        <Kpi tone="accent" label="Cycle Time — მედიანა" value={fmtWork(median(cycles), cal, true)} foot={`${cycles.length} გარიგება (დაწყებული)`} />
        <Kpi label="Cycle Time — საშუალო" value={fmtWork(avg(cycles), cal, true)} />
      </div>

      <div className="card">
        <div className="row"><h3>დრო ეტაპების მიხედვით</h3><span className="spacer" />
          <label className="check small"><input type="checkbox" checked={openSeg} onChange={(e) => setOpenSeg(e.target.checked)} /> მიმდინარე (დაუსრულებელი) ეტაპების ჩათვლით</label>
        </div>
        <div className="sub">რამდენ სამუშაო დღეს რჩება გარიგება თითოეულ ეტაპზე · ყველა გარიგება შერჩეული ფილტრით</div>
        <div style={{ height: Math.max(220, chart.length * 34) }}>
          <ResponsiveContainer>
            <BarChart data={chart} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }} barCategoryGap="28%" barGap={2}>
              <CartesianGrid stroke="#eee7cf" horizontal={false} />
              <XAxis type="number" {...axisProps} unit=" დ" />
              <YAxis type="category" dataKey="stage" {...axisProps} width={200} tick={{ ...axisProps.tick, fontSize: 11.5 }} />
              <Tooltip content={<ChartTip fmt={(v: number) => `${v?.toFixed(1)} სამ. დღე`} />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
              <Bar dataKey="median" name="მედიანა" fill={SERIES.accent} radius={[0, 4, 4, 0]} />
              <Bar dataKey="avg" name="საშუალო" fill={SERIES.primary} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="legend"><span><i style={{ background: SERIES.accent }} />მედიანა</span><span><i style={{ background: SERIES.primary }} />საშუალო</span></div>
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <h3>Lead / Cycle Time ჭრილში</h3><span className="spacer" />
          {canExport(profile) && <button className="btn sm" onClick={() => downloadCsv(`timing-${dim}.csv`, [["ჭრილი", "გარიგებები", "Lead საშ. (სამ. დღე)", "Lead მედიანა", "Cycle საშ.", "Cycle მედიანა"], ...sorted.map((r) => [r.key, r.n, days(r.la), days(r.lm), days(r.ca), days(r.cm)])])}>CSV ექსპორტი</button>}
        </div>
        <Tabs<Dim> value={dim} onChange={setDim} items={[["project", "პროექტი"], ["responsible", "პასუხისმგებელი"], ["source", "წყარო"], ["sourceGroup", "არხების ჯგუფი"]]} />
        <div className="table-wrap">
          <table className="t">
            <thead><tr>
              <SortTh k="key" label="ჭრილი" sort={sort} setSort={setSort} />
              <SortTh k="n" label="გარიგებები" sort={sort} setSort={setSort} right />
              <SortTh k="lm" label="Lead — მედიანა" sort={sort} setSort={setSort} right />
              <SortTh k="la" label="Lead — საშუალო" sort={sort} setSort={setSort} right />
              <SortTh k="cm" label="Cycle — მედიანა" sort={sort} setSort={setSort} right />
              <SortTh k="ca" label="Cycle — საშუალო" sort={sort} setSort={setSort} right />
            </tr></thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.key}><td>{r.key}</td><td className="r">{r.n}</td>
                  <td className="r"><b>{fmtWork(r.lm, cal, true)}</b></td><td className="r">{fmtWork(r.la, cal, true)}</td>
                  <td className="r"><b>{fmtWork(r.cm, cal, true)}</b></td><td className="r">{fmtWork(r.ca, cal, true)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3>ეტაპების ცხრილი</h3>
        <div className="sub">ვიზიტების რაოდენობა და დრო ეტაპზე (სამუშაო დრო)</div>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>ეტაპი</th><th>ჯგუფი</th><th className="r">ვიზიტები</th><th className="r">მედიანა</th><th className="r">საშუალო</th></tr></thead>
            <tbody>{stages.map((s) => (
              <tr key={s.stage_id}><td>{s.stage}</td><td><span className={`pill g-${s.grp}`}>{GROUP_LABEL[s.grp]}</span></td><td className="r">{s.count}</td><td className="r">{fmtWork(s.median, cal, true)}</td><td className="r">{fmtWork(s.avg, cal, true)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <SalesReport />
    </div>
  );
}
