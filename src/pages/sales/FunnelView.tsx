import { useMemo, useState } from "react";
import { useSales, FUNNEL_RAMP } from "./common";
import { EnrichedDeal, funnel, groupBy } from "../../lib/metrics";
import { downloadCsv, fmtPct, pct } from "../../lib/format";
import { projectColor } from "../../lib/brand";
import { SortState, SortTh, Tabs, sortRows } from "../../components/ui";
import { useAuth } from "../../auth";
import { canExport } from "../../lib/domain";

type Dim = "sourceGroup" | "source" | "channelLabel" | "project" | "responsible";
const DIMS: [Dim, string][] = [["sourceGroup", "არხების ჯგუფი"], ["source", "წყარო"], ["channelLabel", "რა არხით გაიგო"], ["project", "პროექტი"], ["responsible", "პასუხისმგებელი"]];

export function FunnelView() {
  const { deals, sales, booked } = useSales();
  const { profile } = useAuth();
  const [dim, setDim] = useState<Dim>("sourceGroup");
  const [sort, setSort] = useState<SortState>({ key: "leads", dir: -1 });
  // ლიდები/აქტიური — პერიოდში შექმნილი; დაჯავშნილი — დაჯავშნის თარიღით; კონტრაქტი — ხელშეკრულების გაფორმების თარიღით
  const f = { ...funnel(deals), booked: booked.length, contracted: sales.length };
  const steps = [
    { label: "ლიდები (ყველა)", n: f.leads },
    { label: "აქტიური", n: f.active },
    { label: "დაჯავშნილი (ჯავშნის თარიღით)", n: f.booked },
    { label: "კონტრაქტი (ხელშ. თარიღით)", n: f.contracted },
  ];

  const rows = useMemo(() => {
    const key = (d: EnrichedDeal) => String(d[dim]);
    const byDeals = groupBy(deals, key), bySales = groupBy(sales, key), byBooked = groupBy(booked, key);
    return [...new Set([...byDeals.keys(), ...bySales.keys(), ...byBooked.keys()])].map((k) => [k, byDeals.get(k) ?? [], bySales.get(k)?.length ?? 0, byBooked.get(k)?.length ?? 0] as const);
  }, [deals, sales, booked, dim]).map(([key, xs, sold, bk]) => {
    const c = { ...funnel(xs), booked: bk, contracted: sold };
    return {
      key, ...c,
      la: pct(c.active, c.leads), ab: pct(c.booked, c.active), bc: pct(c.contracted, c.booked), lc: pct(c.contracted, c.leads),
      share: pct(c.contracted, f.contracted),
    };
  });
  const sorted = sortRows(rows, sort, (r: any, k) => r[k]);
  const dimLabel = DIMS.find((d) => d[0] === dim)![1];

  function exportCsv() {
    downloadCsv(`funnel-${dim}.csv`, [
      [dimLabel, "ლიდები", "აქტიური", "დაჯავშნილი", "კონტრაქტი", "ლიდი→აქტიური", "აქტიური→ჯავშანი", "ჯავშანი→კონტრაქტი", "ლიდი→კონტრაქტი", "წილი კონტრაქტებში"],
      ...sorted.map((r) => [r.key, r.leads, r.active, r.booked, r.contracted, fmtPct(r.la), fmtPct(r.ab), fmtPct(r.bc), fmtPct(r.lc), fmtPct(r.share)]),
    ]);
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card">
        <h3>Sales Funnel</h3>
        <div className="sub">ლიდები და აქტიური — პერიოდში შექმნილი გარიგებები, რომლებმაც ოდესმე მიაღწიეს ამ ეტაპს (ან შემდეგს). დაჯავშნილი — პერიოდში დაჯავშნილი (ბეს შეთანხმება ან შემდეგი ეტაპი) ყველა გარიგება, წინა თვეებში შექმნილის ჩათვლით. კონტრაქტი — გაყიდვები ხელშეკრულების გაფორმების თარიღით, ეტაპები: გადასამოწმებელი ხელშეკრულება, დახარვეზებული ხელშეკრულება, გადამოწმებული/პირველი ტრანში, დასრულება.</div>
        {steps.map((s, i) => (
          <div className="funnel-row" key={s.label}>
            <b>{s.label}</b>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className="funnel-bar" style={{ width: `${Math.max(4, (s.n / Math.max(1, f.leads)) * 100)}%`, background: FUNNEL_RAMP[i] }} aria-hidden />
              <span className="num" style={{ fontWeight: 800 }}>{s.n}</span>
            </div>
            <span className="small muted num">{i === 0 ? "—" : `${fmtPct(pct(s.n, steps[i - 1].n))} წინა ეტაპიდან`}</span>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <h3>ძაბრი ჭრილში</h3>
          <span className="spacer" />
          {canExport(profile) && <button className="btn sm" onClick={exportCsv}>CSV ექსპორტი</button>}
        </div>
        <Tabs<Dim> value={dim} onChange={setDim} items={DIMS} />
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <SortTh k="key" label={dimLabel} sort={sort} setSort={setSort} />
                <SortTh k="leads" label="ლიდები" sort={sort} setSort={setSort} right />
                <SortTh k="active" label="აქტიური" sort={sort} setSort={setSort} right />
                <SortTh k="booked" label="დაჯავშნ." sort={sort} setSort={setSort} right />
                <SortTh k="contracted" label="კონტრაქტი" sort={sort} setSort={setSort} right />
                <SortTh k="la" label="ლიდი→აქტ." sort={sort} setSort={setSort} right />
                <SortTh k="ab" label="აქტ.→ჯავშ." sort={sort} setSort={setSort} right />
                <SortTh k="bc" label="ჯავშ.→კონტრ." sort={sort} setSort={setSort} right />
                <SortTh k="lc" label="ლიდი→კონტრ." sort={sort} setSort={setSort} right />
                <SortTh k="share" label="წილი კონტრ." sort={sort} setSort={setSort} right />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.key}>
                  <td>{dim === "project" && <span className="pill" style={{ background: "transparent", padding: 0, marginRight: 6 }}><span className="dot" style={{ color: projectColor(r.key) }} /></span>}{r.key}</td>
                  <td className="r">{r.leads}</td><td className="r">{r.active}</td><td className="r">{r.booked}</td><td className="r"><b>{r.contracted}</b></td>
                  <td className="r">{fmtPct(r.la)}</td><td className="r">{fmtPct(r.ab)}</td><td className="r">{fmtPct(r.bc)}</td><td className="r"><b>{fmtPct(r.lc)}</b></td><td className="r">{fmtPct(r.share)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td>სულ</td><td className="r">{f.leads}</td><td className="r">{f.active}</td><td className="r">{f.booked}</td><td className="r">{f.contracted}</td>
                <td className="r">{fmtPct(pct(f.active, f.leads))}</td><td className="r">{fmtPct(pct(f.booked, f.active))}</td><td className="r">{fmtPct(pct(f.contracted, f.booked))}</td><td className="r">{fmtPct(pct(f.contracted, f.leads))}</td><td className="r">100%</td></tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
