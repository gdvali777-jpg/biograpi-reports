import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSales, ChartTip, axisProps, SERIES } from "./common";
import { funnel, groupBy, median } from "../../lib/metrics";
import { fmtWork } from "../../lib/worktime";
import { fmtMoney, fmtNum, fmtPct, localDay, pct } from "../../lib/format";
import { projectColor } from "../../lib/brand";
import { Kpi } from "../../components/ui";

export function Overview() {
  const { deals, cal } = useSales();
  const f = funnel(deals);
  const won = deals.filter((d) => d.outcome === "won");
  const leadMed = median(won.map((d) => d.leadMin!).filter((x) => x !== null));
  const cycleMed = median(won.map((d) => d.cycleMin!).filter((x) => x !== null));
  const contractValue = deals.filter((d) => d.maxRank >= 4 && d.outcome !== "lost").reduce((s, d) => s + (d.apt.total ?? 0), 0);

  const weekly = useMemo(() => {
    const m = new Map<string, { week: string; created: number; contracted: number }>();
    for (const d of deals) {
      const day = new Date(localDay(d.createdMs) + "T00:00:00Z");
      const dow = (day.getUTCDay() + 6) % 7;
      const wk = new Date(day.getTime() - dow * 864e5).toISOString().slice(0, 10);
      const e = m.get(wk) ?? { week: wk, created: 0, contracted: 0 };
      e.created++; if (d.maxRank >= 4) e.contracted++;
      m.set(wk, e);
    }
    return [...m.values()].sort((a, b) => a.week.localeCompare(b.week)).map((x) => ({ ...x, label: x.week.slice(5).split("-").reverse().join(".") }));
  }, [deals]);

  const byProject = useMemo(() => [...groupBy(deals.filter((d) => d.maxRank >= 4), (d) => d.project)]
    .map(([project, xs]) => ({ project, count: xs.length, value: xs.reduce((s, d) => s + (d.apt.total ?? 0), 0) }))
    .sort((a, b) => b.count - a.count), [deals]);

  const bySource = useMemo(() => [...groupBy(deals, (d) => d.source)].map(([source, xs]) => {
    const fc = funnel(xs);
    return { source, ...fc };
  }).sort((a, b) => b.leads - a.leads), [deals]);
  const maxLeads = Math.max(1, ...bySource.map((s) => s.leads));

  const byResp = useMemo(() => [...groupBy(deals, (d) => d.responsible)].map(([name, xs]) => {
    const fc = funnel(xs);
    const w = xs.filter((d) => d.outcome === "won");
    return { name, ...fc, lead: median(w.map((d) => d.leadMin!)), cycle: median(w.map((d) => d.cycleMin!).filter((x) => x !== null)) };
  }).sort((a, b) => b.contracted - a.contracted || b.leads - a.leads), [deals]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid g4">
        <Kpi label="გარიგებები (ლიდები)" value={fmtNum(f.leads)} foot="შექმნილი შერჩეულ პერიოდში" />
        <Kpi label="აქტიურ ეტაპამდე მისული" value={fmtNum(f.active)} foot={`${fmtPct(pct(f.active, f.leads))} ლიდებიდან`} />
        <Kpi label="დაჯავშნილი" value={fmtNum(f.booked)} foot={`${fmtPct(pct(f.booked, f.active))} აქტიურიდან`} />
        <Kpi tone="accent" label="კონტრაქტი" value={fmtNum(f.contracted)} foot={`კონვერსია ლიდიდან ${fmtPct(pct(f.contracted, f.leads))}`} />
      </div>
      <div className="grid g3">
        <Kpi tone="dark" label="Lead Time (მედიანა, კონტრაქტი)" value={fmtWork(leadMed, cal, true)} foot="შექმნიდან კონტრაქტამდე · სამუშაო დრო" />
        <Kpi tone="dark" label="Cycle Time (მედიანა, კონტრაქტი)" value={fmtWork(cycleMed, cal, true)} foot="აქტიური ეტაპიდან კონტრაქტამდე · სამუშაო დრო" />
        <Kpi label="კონტრაქტების ღირებულება" value={fmtMoney(contractValue)} foot={`${won.length} კონტრაქტის ეტაპზე ახლა`} />
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>ახალი გარიგებები კვირების მიხედვით</h3>
          <div className="sub">კვირა იწყება ორშაბათს · გარიგების შექმნის თარიღით</div>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={weekly} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#eee7cf" vertical={false} />
                <XAxis dataKey="label" {...axisProps} minTickGap={24} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip content={<ChartTip />} cursor={{ stroke: "#d6cca4" }} />
                <Line type="monotone" dataKey="created" name="ახალი გარიგებები" stroke={SERIES.primary} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                <Line type="monotone" dataKey="contracted" name="მათგან კონტრაქტამდე" stroke={SERIES.accent} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="legend"><span><i style={{ background: SERIES.primary }} />ახალი გარიგებები</span><span><i style={{ background: SERIES.accent }} />მათგან კონტრაქტამდე მისული</span></div>
        </div>

        <div className="card">
          <h3>კონტრაქტები პროექტების მიხედვით</h3>
          <div className="sub">ფერი = პროექტის ბრენდის ფერი</div>
          <div style={{ height: 264 }}>
            <ResponsiveContainer>
              <BarChart data={byProject} margin={{ top: 8, right: 12, left: -18, bottom: 0 }} barCategoryGap="22%">
                <CartesianGrid stroke="#eee7cf" vertical={false} />
                <XAxis dataKey="project" {...axisProps} interval={0} tick={{ ...axisProps.tick, fontSize: 10 }} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip content={<ChartTip fmt={(v: number, p: any) => `${v} · ${fmtMoney(p.payload.value)}`} />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
                <Bar dataKey="count" name="კონტრაქტი" radius={[4, 4, 0, 0]}>
                  {byProject.map((p) => <Cell key={p.project} fill={projectColor(p.project)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>წყაროები</h3>
          <div className="sub">ლიდები და კონტრაქტამდე მისული გარიგებები</div>
          <div className="table-wrap" style={{ maxHeight: 420 }}>
            <table className="t">
              <thead><tr><th>წყარო</th><th className="r">ლიდები</th><th className="r">კონტრაქტი</th><th className="r">კონვერსია</th></tr></thead>
              <tbody>
                {bySource.map((s) => (
                  <tr key={s.source}>
                    <td className="bar-cell"><div className="b" style={{ width: `${(s.leads / maxLeads) * 100}%` }} /><span>{s.source}</span></td>
                    <td className="r">{s.leads}</td><td className="r">{s.contracted}</td><td className="r">{fmtPct(pct(s.contracted, s.leads))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h3>პასუხისმგებელი პირები</h3>
          <div className="sub">დროები — მედიანა კონტრაქტამდე მისულ გარიგებებზე</div>
          <div className="table-wrap" style={{ maxHeight: 420 }}>
            <table className="t">
              <thead><tr><th>პასუხისმგებელი</th><th className="r">ლიდები</th><th className="r">კონტრ.</th><th className="r">კონვ.</th><th className="r">Lead Time</th><th className="r">Cycle Time</th></tr></thead>
              <tbody>
                {byResp.map((r) => (
                  <tr key={r.name}>
                    <td>{r.name}</td><td className="r">{r.leads}</td><td className="r">{r.contracted}</td>
                    <td className="r">{fmtPct(pct(r.contracted, r.leads))}</td>
                    <td className="r">{fmtWork(r.lead, cal, true)}</td><td className="r">{fmtWork(r.cycle, cal, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
