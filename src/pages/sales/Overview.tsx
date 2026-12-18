import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSales, ChartTip, axisProps, SERIES } from "./common";
import { funnel, groupBy, median } from "../../lib/metrics";
import { fmtWork } from "../../lib/worktime";
import { fmtMoney, fmtNum, fmtPct, pct } from "../../lib/format";
import { buildWeeklySeries, weeklyChartMinWidth, weeklyCountLabel, weeklyMinPointSize } from "../../lib/overviewWeekly";
import { projectColor } from "../../lib/brand";
import { Kpi } from "../../components/ui";
import {
  DEFAULT_RESP_SORT,
  DEFAULT_SOURCE_SORT,
  RESP_DEFAULT_DIR,
  SOURCE_DEFAULT_DIR,
  type ColumnSort,
  type SortDir,
  sortResponsible,
  sortSources,
  toggleSort,
} from "../../lib/overviewSort";

function SortHead<K extends string>({ k, label, sort, defaults, onSort, right }: {
  k: K;
  label: string;
  sort: ColumnSort<K>;
  defaults: Readonly<Record<K, SortDir>>;
  onSort: (next: ColumnSort<K>) => void;
  right?: boolean;
}) {
  const active = sort.key === k;
  return (
    <th className={right ? "sortable r" : "sortable"} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="sort-hit" onClick={() => onSort(toggleSort(sort, k, defaults))}>
        {label}{active ? <span aria-hidden="true">{sort.dir === "asc" ? " ↑" : " ↓"}</span> : null}
      </button>
    </th>
  );
}

export function Overview() {
  const { deals, sales, booked, bookedTrash, cancels, cal } = useSales();
  const [sourceSort, setSourceSort] = useState(DEFAULT_SOURCE_SORT);
  const [respSort, setRespSort] = useState(DEFAULT_RESP_SORT);
  const f = funnel(deals);
  const leadMed = median(sales.map((d) => d.leadMin!).filter((x) => x !== null));
  const cycleMed = median(sales.map((d) => d.cycleMin!).filter((x) => x !== null));
  const salesValue = sales.reduce((s, d) => s + (d.apt.total ?? 0), 0);
  const weekly = useMemo(() => buildWeeklySeries(deals, sales), [deals, sales]);
  const weeklyMinWidth = weeklyChartMinWidth(weekly.length);

  const byProject = useMemo(() => [...groupBy(sales, (d) => d.project)]
    .map(([project, xs]) => ({ project, count: xs.length, value: xs.reduce((s, d) => s + (d.apt.total ?? 0), 0) }))
    .sort((a, b) => b.count - a.count), [sales]);

  const bySource = useMemo(() => {
    const ld = groupBy(deals, (d) => d.source), sd = groupBy(sales, (d) => d.source);
    const rows = [...new Set([...ld.keys(), ...sd.keys()])].map((source) => ({ source, leads: ld.get(source)?.length ?? 0, contracted: sd.get(source)?.length ?? 0 }));
    return sortSources(rows, sourceSort);
  }, [deals, sales, sourceSort]);
  const maxLeads = Math.max(1, ...bySource.map((s) => s.leads));

  const byResp = useMemo(() => {
    const sold = groupBy(sales, (d) => d.responsible);
    const names = new Set([...groupBy(deals, (d) => d.responsible).keys(), ...sold.keys()]);
    const rows = [...names].map((name) => {
      const xs = deals.filter((d) => d.responsible === name);
      const w = sold.get(name) ?? [];
      return { name, ...funnel(xs), sold: w.length, lead: median(w.map((d) => d.leadMin!).filter((x) => x !== null)), cycle: median(w.map((d) => d.cycleMin!).filter((x) => x !== null)) };
    });
    return sortResponsible(rows, respSort);
  }, [deals, sales, respSort]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid g4">
        <Kpi tone="accent" label="გაყიდვები (ხელშეკრულებები)" value={fmtNum(sales.length)} foot="გაფორმების თარიღით · გაუქმება და ბინის ცვლილება არ ემატება" />
        <Kpi label="გაყიდვების ღირებულება" value={fmtMoney(salesValue)} foot="ჯამი ბინების ფასებით" />
        <Kpi tone="dark" label="Lead Time (მედიანა)" value={fmtWork(leadMed, cal, true)} foot="გაყიდვებზე: შექმნიდან „გადასამოწმებელ ხელშეკრულებამდე“ · სამუშაო დრო" />
        <Kpi tone="dark" label="Cycle Time (მედიანა)" value={fmtWork(cycleMed, cal, true)} foot="გაყიდვებზე: აქტიური ეტაპიდან „გადასამოწმებელ ხელშეკრულებამდე“" />
      </div>
      <div className="grid g4">
        <Kpi label="ახალი გარიგებები (ლიდები)" value={fmtNum(f.leads)} foot="შექმნილი შერჩეულ პერიოდში" />
        <Kpi label="აქტიურ ეტაპამდე მისული" value={fmtNum(f.active)} foot={`${fmtPct(pct(f.active, f.leads))} ამ ლიდებიდან`} />
        <Kpi label="დაჯავშნილი" value={fmtNum(booked.length)} foot={`დაჯავშნის თარიღით (ბეს შეთანხმება და შემდეგ) · გაყიდვა/ლიდი ${fmtPct(pct(sales.length, f.leads))}${bookedTrash ? ` · Trash-ის გამო არ ჩაითვალა: ${bookedTrash}` : ""}`} />
        <Kpi label="გაუქმებული ხელშეკრულებები" value={fmtNum(cancels.length)} foot="გაუქმების თარიღით შერჩეულ პერიოდში" />
      </div>

      <div className="grid g2">
        <div className="card">
          <h3>ახალი გარიგებები და გაყიდვები კვირების მიხედვით</h3>
          <div className="sub">კვირა იწყება ორშაბათს · გარიგებები შექმნის თარიღით, გაყიდვები ხელშეკრულების თარიღით</div>
          <div style={{ width: "100%", maxWidth: "100%", minWidth: 0, overflowX: "auto" }}>
            <div style={{ height: 240, width: weeklyMinWidth ? `max(100%, ${weeklyMinWidth}px)` : "100%" }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekly} margin={{ top: 22, right: 12, left: 0, bottom: 0 }} barGap={6} barCategoryGap="16%">
                  <CartesianGrid stroke="#eee7cf" vertical={false} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={24} />
                  <YAxis {...axisProps} allowDecimals={false} width={36} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
                  <Bar dataKey="created" name="ახალი გარიგებები" fill={SERIES.primary} radius={[4, 4, 0, 0]} minPointSize={weeklyMinPointSize}>
                    <LabelList dataKey="created" position="top" formatter={weeklyCountLabel} style={{ fill: "#1a1120", fontSize: 12, fontWeight: 700 }} />
                  </Bar>
                  <Bar dataKey="sold" name="გაყიდვები (4 სტატუსის ჯამი)" fill={SERIES.accent} radius={[4, 4, 0, 0]} minPointSize={weeklyMinPointSize}>
                    <LabelList dataKey="sold" position="top" formatter={weeklyCountLabel} style={{ fill: "#1a1120", fontSize: 12, fontWeight: 700 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="legend"><span><i style={{ background: SERIES.primary }} />ახალი გარიგებები</span><span><i style={{ background: SERIES.accent }} />გაყიდვები (4 სტატუსის ჯამი)</span></div>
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
              <thead><tr>
                <SortHead k="source" label="წყარო" sort={sourceSort} defaults={SOURCE_DEFAULT_DIR} onSort={setSourceSort} />
                <SortHead k="leads" label="ლიდები" sort={sourceSort} defaults={SOURCE_DEFAULT_DIR} onSort={setSourceSort} right />
                <SortHead k="contracted" label="კონტრაქტი" sort={sourceSort} defaults={SOURCE_DEFAULT_DIR} onSort={setSourceSort} right />
                <SortHead k="conversion" label="კონვერსია" sort={sourceSort} defaults={SOURCE_DEFAULT_DIR} onSort={setSourceSort} right />
              </tr></thead>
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
              <thead><tr>
                <SortHead k="name" label="პასუხისმგებელი" sort={respSort} defaults={RESP_DEFAULT_DIR} onSort={setRespSort} />
                <SortHead k="sold" label="გაყიდვები" sort={respSort} defaults={RESP_DEFAULT_DIR} onSort={setRespSort} right />
                <SortHead k="leads" label="ლიდები" sort={respSort} defaults={RESP_DEFAULT_DIR} onSort={setRespSort} right />
                <SortHead k="conversion" label="კონვ." sort={respSort} defaults={RESP_DEFAULT_DIR} onSort={setRespSort} right />
                <SortHead k="lead" label="Lead Time" sort={respSort} defaults={RESP_DEFAULT_DIR} onSort={setRespSort} right />
                <SortHead k="cycle" label="Cycle Time" sort={respSort} defaults={RESP_DEFAULT_DIR} onSort={setRespSort} right />
              </tr></thead>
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
