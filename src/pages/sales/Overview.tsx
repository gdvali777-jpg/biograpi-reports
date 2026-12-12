import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSales, ChartTip, axisProps, SERIES } from "./common";
import { funnel, groupBy, median } from "../../lib/metrics";
import { fmtWork } from "../../lib/worktime";
import { fmtMoney, fmtNum, fmtPct, localDay, pct } from "../../lib/format";
import { projectColor } from "../../lib/brand";
import { Kpi } from "../../components/ui";

export function Overview() {
  const { deals, sales, cancels, cal } = useSales();
  const f = funnel(deals);
  const leadMed = median(sales.map((d) => d.leadMin!).filter((x) => x !== null));
  const cycleMed = median(sales.map((d) => d.cycleMin!).filter((x) => x !== null));
  const salesValue = sales.reduce((s, d) => s + (d.apt.total ?? 0), 0);
  const weekOf = (day: string) => {
    const t = new Date(day + "T00:00:00Z");
    return new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
  };

  const weekly = useMemo(() => {
    const m = new Map<string, { week: string; created: number; sold: number }>();
    const at = (wk: string) => { const e = m.get(wk) ?? { week: wk, created: 0, sold: 0 }; m.set(wk, e); return e; };
    for (const d of deals) at(weekOf(localDay(d.createdMs))).created++;
    for (const d of sales) at(weekOf(d.contract_date!)).sold++;
    return [...m.values()].sort((a, b) => a.week.localeCompare(b.week)).map((x) => ({ ...x, label: x.week.slice(5).split("-").reverse().join(".") }));
  }, [deals, sales]);

  const byProject = useMemo(() => [...groupBy(sales, (d) => d.project)]
    .map(([project, xs]) => ({ project, count: xs.length, value: xs.reduce((s, d) => s + (d.apt.total ?? 0), 0) }))
    .sort((a, b) => b.count - a.count), [sales]);

  const bySource = useMemo(() => {
    const ld = groupBy(deals, (d) => d.source), sd = groupBy(sales, (d) => d.source);
    return [...new Set([...ld.keys(), ...sd.keys()])].map((source) => ({ source, leads: ld.get(source)?.length ?? 0, contracted: sd.get(source)?.length ?? 0 }))
      .sort((a, b) => b.leads - a.leads || b.contracted - a.contracted);
  }, [deals, sales]);
  const maxLeads = Math.max(1, ...bySource.map((s) => s.leads));

  const byResp = useMemo(() => {
    const sold = groupBy(sales, (d) => d.responsible);
    const names = new Set([...groupBy(deals, (d) => d.responsible).keys(), ...sold.keys()]);
    return [...names].map((name) => {
      const xs = deals.filter((d) => d.responsible === name);
      const w = sold.get(name) ?? [];
      return { name, ...funnel(xs), sold: w.length, lead: median(w.map((d) => d.leadMin!).filter((x) => x !== null)), cycle: median(w.map((d) => d.cycleMin!).filter((x) => x !== null)) };
    }).sort((a, b) => b.sold - a.sold || b.leads - a.leads);
  }, [deals, sales]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid g4">
        <Kpi tone="accent" label="გაყიდვები (ხელშეკრულებები)" value={fmtNum(sales.length)} foot="გაფორმების თარიღით · გაუქმება და ბინის ცვლილება არ ემატება" />
        <Kpi label="გაყიდვების ღირებულება" value={fmtMoney(salesValue)} foot="ჯამი ბინების ფასებით" />
        <Kpi tone="dark" label="Lead Time (მედიანა)" value={fmtWork(leadMed, cal, true)} foot="გაყიდვებზე: შექმნიდან კონტრაქტამდე · სამუშაო დრო" />
        <Kpi tone="dark" label="Cycle Time (მედიანა)" value={fmtWork(cycleMed, cal, true)} foot="გაყიდვებზე: აქტიური ეტაპიდან კონტრაქტამდე" />
      </div>
      <div className="grid g4">
        <Kpi label="ახალი გარიგებები (ლიდები)" value={fmtNum(f.leads)} foot="შექმნილი შერჩეულ პერიოდში" />
        <Kpi label="აქტიურ ეტაპამდე მისული" value={fmtNum(f.active)} foot={`${fmtPct(pct(f.active, f.leads))} ამ ლიდებიდან`} />
        <Kpi label="დაჯავშნამდე მისული" value={fmtNum(f.booked)} foot={`${fmtPct(pct(f.booked, f.active))} აქტიურიდან · გაყიდვა/ლიდი ${fmtPct(pct(sales.length, f.leads))}`} />
        <Kpi label="გაუქმებული ხელშეკრულებები" value={fmtNum(cancels.length)} foot="გაუქმების თარიღით შერჩეულ პერიოდში" />
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>ახალი გარიგებები და გაყიდვები კვირების მიხედვით</h3>
          <div className="sub">კვირა იწყება ორშაბათს · გარიგებები შექმნის თარიღით, გაყიდვები ხელშეკრულების თარიღით</div>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={weekly} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#eee7cf" vertical={false} />
                <XAxis dataKey="label" {...axisProps} minTickGap={24} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip content={<ChartTip />} cursor={{ stroke: "#d6cca4" }} />
                <Line type="monotone" dataKey="created" name="ახალი გარიგებები" stroke={SERIES.primary} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                <Line type="monotone" dataKey="sold" name="გაყიდვები" stroke={SERIES.accent} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="legend"><span><i style={{ background: SERIES.primary }} />ახალი გარიგებები</span><span><i style={{ background: SERIES.accent }} />გაყიდვები (ხელშეკრულებები)</span></div>
        </div>

        <div className="card">
          <h3>გაყიდვები პროექტების მიხედვით</h3>
          <div className="sub">ხელშეკრულების თარიღით · ფერი = პროექტის ბრენდის ფერი</div>
          <div style={{ height: Math.max(160, byProject.length * 34 + 16) }}>
            <ResponsiveContainer>
              <BarChart data={byProject} layout="vertical" margin={{ top: 4, right: 44, left: 0, bottom: 4 }} barCategoryGap="22%">
                <CartesianGrid stroke="#eee7cf" horizontal={false} />
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis type="category" dataKey="project" {...axisProps} width={84} interval={0} tick={{ ...axisProps.tick, fontSize: 11, fontWeight: 700 }} />
                <Tooltip content={<ChartTip fmt={(v: number, p: any) => `${v} · ${fmtMoney(p.payload.value)}`} />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
                <Bar dataKey="count" name="გაყიდვები" radius={[0, 4, 4, 0]} minPointSize={3}>
                  {byProject.map((p) => <Cell key={p.project} fill={projectColor(p.project)} />)}
                  <LabelList dataKey="count" position="right" style={{ fill: "#1a1120", fontSize: 12, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>წყაროები</h3>
          <div className="sub">ლიდები შექმნის თარიღით · კონტრაქტი ხელშეკრულების გაფორმების თარიღით</div>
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
          <div className="sub">გაყიდვები ხელშეკრულების თარიღით · ლიდები და კონვერსია შექმნის თარიღით · დროები — მედიანა გაყიდვებზე</div>
          <div className="table-wrap" style={{ maxHeight: 420 }}>
            <table className="t">
              <thead><tr><th>პასუხისმგებელი</th><th className="r">გაყიდვები</th><th className="r">ლიდები</th><th className="r">კონვ.</th><th className="r">Lead Time</th><th className="r">Cycle Time</th></tr></thead>
              <tbody>
                {byResp.map((r) => (
                  <tr key={r.name}>
                    <td>{r.name}</td><td className="r"><b>{r.sold}</b></td><td className="r">{r.leads}</td>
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
