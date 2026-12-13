import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { Alert, Loading, useAsync } from "../../components/ui";
import { api } from "../../lib/api";
import {
  buildChannels,
  buildCitizenship,
  buildCountry,
  buildFunnel,
  buildLifecycle,
  buildProducts,
  buildRefusal,
  buildWeekly,
  cohortLeadToSold,
  countStatus,
  sumChannelLines,
} from "../../lib/marketingAggregate";
import { CHANNEL_COLOR } from "../../lib/marketingChannels";
import { canOpenMarketingAnalytics } from "../../lib/marketingDeals";
import {
  DEFAULT_MARKETING_MONTH,
  defaultWeekMonday,
  monthBounds,
  monthLabel,
  previousRange,
  weekRange,
  weeksOverlappingMonth,
} from "../../lib/marketingPeriod";
import { fmtMoney, fmtNum, fmtPct } from "../../lib/format";
import { axisProps, ChartTip } from "../sales/common";

type AnalyticsTab = "overview" | "channels" | "funnel" | "products" | "refusal" | "lifecycle" | "demographics" | "cost" | "external" | "faq";
type Grain = "month" | "week";

const TABS: [AnalyticsTab, string][] = [
  ["overview", "Overview"],
  ["channels", "Channels"],
  ["funnel", "Funnel"],
  ["products", "Products"],
  ["refusal", "Refusal Analysis"],
  ["lifecycle", "Lifecycle"],
  ["demographics", "Demographics"],
  ["cost", "Cost / Revenue"],
  ["external", "External Factors"],
  ["faq", "FAQ & Objections"],
];

const SOON = new Set<AnalyticsTab>(["cost", "external", "faq"]);

const KPI_TONE = ["#058a9c", "#416ec3", "#b63a32", "#2e7d5e", "#c47c1a", "#7a5ea7", "#204037", "#24427e"];

export function MarketingAnalytics() {
  const { profile } = useAuth();
  if (!canOpenMarketingAnalytics(profile)) return <div className="empty">ამ ანგარიშზე წვდომა არ გაქვთ.</div>;
  return <AnalyticsBody />;
}

function AnalyticsBody() {
  const [month, setMonth] = useState(DEFAULT_MARKETING_MONTH);
  const [grain, setGrain] = useState<Grain>("month");
  const [weekMonday, setWeekMonday] = useState(() => defaultWeekMonday(DEFAULT_MARKETING_MONTH));
  const [tab, setTab] = useState<AnalyticsTab>("overview");
  const weeks = useMemo(() => weeksOverlappingMonth(month), [month]);

  useEffect(() => {
    if (weeks.length && !weeks.some((week) => week.monday === weekMonday)) setWeekMonday(defaultWeekMonday(month));
  }, [month, weeks, weekMonday]);

  const range = grain === "month" ? monthBounds(month) : weekRange(weekMonday);
  const prev = previousRange(grain, month, weekMonday);
  const pack = useAsync(async () => {
    const [created, contract, prevCreated, prevContract] = await Promise.all([
      api.marketingDeals(range.from, range.to, "created"),
      api.marketingDeals(range.from, range.to, "contract"),
      api.marketingDeals(prev.from, prev.to, "created"),
      api.marketingDeals(prev.from, prev.to, "contract"),
    ]);
    return { created, contract, prevCreated, prevContract };
  }, [range.from, range.to, prev.from, prev.to]);

  const periodLabel = grain === "month"
    ? monthLabel(month)
    : (weeks.find((week) => week.monday === weekMonday)?.label ?? weekMonday);

  return (
    <div className="mkt">
      <div className="mkt-controls">
        <label className="field">
          <span className="hint">თვე</span>
          <select className="input" aria-label="თვე" value={month} onChange={(event) => setMonth(event.target.value)}>
            {Array.from({ length: 12 }, (_, index) => {
              const value = `2026-${String(index + 1).padStart(2, "0")}`;
              return <option key={value} value={value}>{monthLabel(value)}</option>;
            })}
          </select>
        </label>
        <div className="seg" role="group" aria-label="პერიოდის ბიჯი">
          <button type="button" className={grain === "month" ? "on" : ""} onClick={() => setGrain("month")}>თვე</button>
          <button type="button" className={grain === "week" ? "on" : ""} onClick={() => setGrain("week")}>კვირა</button>
        </div>
        {grain === "week" && (
          <label className="field">
            <span className="hint">ორშაბათი–კვირა</span>
            <select className="input" aria-label="კვირა" value={weekMonday} onChange={(event) => setWeekMonday(event.target.value)}>
              {weeks.map((week) => <option key={week.monday} value={week.monday}>{week.label}</option>)}
            </select>
          </label>
        )}
        <span className="mkt-badge">{periodLabel}</span>
        <span className="mkt-badge">USD</span>
      </div>
      {month === DEFAULT_MARKETING_MONTH && <p className="mkt-live">დეკემბერი ცოცხალი თვეა — რიცხვები იცვლება.</p>}
      <div className="mkt-pills" role="tablist" aria-label="ანალიტიკის ჩანართები">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
            {label}
            {SOON.has(id) && <span className="mkt-mini">მალე</span>}
          </button>
        ))}
      </div>
      {pack.loading && !pack.data && <Loading text="ანალიტიკა იტვირთება…" />}
      {pack.error && <Alert kind="err">{pack.error}</Alert>}
      {pack.data && (
        <AnalyticsTabs
          tab={tab}
          created={pack.data.created}
          contract={pack.data.contract}
          prevCreated={pack.data.prevCreated}
          prevContract={pack.data.prevContract}
          grain={grain}
        />
      )}
    </div>
  );
}

function Delta({ now, was }: { now: number; was: number }) {
  if (!was) return <span className="muted">წინა პერიოდი 0</span>;
  const rel = (now - was) / was;
  const up = rel >= 0;
  return <span className={up ? "mkt-up" : "mkt-down"}>{up ? "▲" : "▼"} {fmtPct(Math.abs(rel))}</span>;
}

function Kpi({ label, value, foot, tone }: { label: string; value: string; foot?: ReactNode; tone: string }) {
  return (
    <article className="mkt-kpi" style={{ borderTopColor: tone }}>
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
      {foot && <div className="foot">{foot}</div>}
    </article>
  );
}

function SoonPanel({ title, text }: { title: string; text: string }) {
  return (
    <section className="card mkt-soon">
      <div className="mkt-soon-top"><h3>{title}</h3><span className="pill warn">მალე</span></div>
      <p>{text}</p>
    </section>
  );
}

function AnalyticsTabs({
  tab, created, contract, prevCreated, prevContract, grain,
}: {
  tab: AnalyticsTab;
  created: Awaited<ReturnType<typeof api.marketingDeals>>;
  contract: Awaited<ReturnType<typeof api.marketingDeals>>;
  prevCreated: Awaited<ReturnType<typeof api.marketingDeals>>;
  prevContract: Awaited<ReturnType<typeof api.marketingDeals>>;
  grain: Grain;
}) {
  const totals = useMemo(() => countStatus(created), [created]);
  const prevTotals = useMemo(() => countStatus(prevCreated), [prevCreated]);
  const contractSold = useMemo(() => contract.filter((deal) => deal.is_sold).length, [contract]);
  const prevContractSold = useMemo(() => prevContract.filter((deal) => deal.is_sold).length, [prevContract]);
  const contractRevenue = useMemo(() => countStatus(contract).revenue, [contract]);
  const channels = useMemo(() => buildChannels(created, contract), [created, contract]);
  const channelSum = useMemo(() => sumChannelLines(channels), [channels]);
  const funnel = useMemo(() => buildFunnel(created, contract), [created, contract]);
  const products = useMemo(() => buildProducts(created, contract), [created, contract]);
  const refusal = useMemo(() => buildRefusal(created), [created]);
  const life = useMemo(() => buildLifecycle(created), [created]);
  const weeks = useMemo(() => buildWeekly(created), [created]);
  const citizenship = useMemo(() => buildCitizenship(created), [created]);
  const country = useMemo(() => buildCountry(created), [created]);
  const leadToSold = cohortLeadToSold(created);

  if (tab === "cost") return <SoonPanel title="ხარჯი და შემოსავალი" text="სარეკლამო ხარჯი, CPL და ROAS ჯერ არ არის დაკავშირებული. ამ ჩანართზე ციფრებს არ ვაჩვენებთ." />;
  if (tab === "external") return <SoonPanel title="გარე ფაქტორები" text="ბაზარი, იპოთეკა და ინფლაცია ჯერ არ არის დაკავშირებული. ციფრებს არ ვაჩვენებთ." />;
  if (tab === "faq") return <SoonPanel title="შეკითხვები და წინააღმდეგობები" text="ზარების თემები და წინააღმდეგობები ჯერ არ არის დაკავშირებული. ციფრებს არ ვაჩვენებთ." />;

  if (tab === "overview") {
    const cards: { label: string; value: string; foot: ReactNode }[] = [
      { label: "ლიდი", value: fmtNum(totals.leads), foot: <><span className="muted">წინა {fmtNum(prevTotals.leads)}</span> <Delta now={totals.leads} was={prevTotals.leads} /></> },
      { label: "დაჯავშნილი", value: fmtNum(totals.booked), foot: <>ახლა ჯავშანზე {fmtNum(totals.currentlyBooked)} · <Delta now={totals.booked} was={prevTotals.booked} /></> },
      { label: "გაყიდული (კოჰორტა)", value: fmtNum(totals.sold), foot: <>ლიდი→გაყიდვა {fmtPct(leadToSold)} · <Delta now={totals.sold} was={prevTotals.sold} /></> },
      { label: "გაყიდული ხელშეკრულებით", value: fmtNum(contractSold), foot: <><Delta now={contractSold} was={prevContractSold} /> · ლიდებზე არ იყოფა</> },
      { label: "ლიდი → ჯავშანი", value: fmtPct(totals.leads ? totals.booked / totals.leads : null), foot: "კოჰორტის დაჯავშნა" },
      { label: "წაგებული", value: fmtNum(totals.lost), foot: <>მომლოდინის გარეშე · ნაგავი {fmtNum(totals.trash)}</> },
      { label: "მომლოდინე", value: fmtNum(totals.waitlist), foot: "ცალკე სტატუსი, წაგებულში არ შედის" },
      { label: "გაუქმებული", value: fmtNum(totals.cancelled), foot: "ეტაპები 30, 31, 19" },
    ];
    return (
      <div className="mkt-stack">
        <p className="mkt-note">ლიდი → გაყიდვა ითვლის მხოლოდ ამ კოჰორტის გაყიდვას ({fmtNum(totals.sold)} / {fmtNum(totals.leads)}). ხელშეკრულებით გაყიდული ({fmtNum(contractSold)}) სხვა პოპულაციაა.</p>
        <div className="mkt-kpis">
          {cards.map((card, index) => <Kpi key={card.label} {...card} tone={KPI_TONE[index % KPI_TONE.length]} />)}
        </div>
        <div className="mkt-kpis mkt-kpis-2">
          <Kpi label="შემოსავალი (კოჰორტა)" value={fmtMoney(totals.revenue, "USD")} tone="#2e7d5e" foot={<>ხელშეკრულებით {fmtMoney(contractRevenue, "USD")} · USD</>} />
          <Kpi label="ციფრული ლიდი" value={fmtNum(totals.digital)} tone="#058a9c" foot={`გამორიცხული ${fmtNum(totals.excluded)} · არხის ჯამს არ ცვლის`} />
        </div>
        <div className="mkt-split">
          <section className="card">
            <h3>{grain === "week" ? "კვირის კოჰორტა" : "კვირეები — შექმნის კვირა"}</h3>
            <p className="sub">გაყიდვა იმ კვირის ლიდების კოჰორტაა, ხელშეკრულების კვირა არა.</p>
            {weeks.length ? (
              <div className="mkt-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeks} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#eee7cf" vertical={false} />
                    <XAxis dataKey="label" {...axisProps} />
                    <YAxis {...axisProps} allowDecimals={false} width={32} />
                    <Tooltip content={<ChartTip />} />
                    <Bar dataKey="leads" name="ლიდი" fill="#058a9c" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="cohortSold" name="გაყიდული (კოჰორტა)" fill="#2e7d5e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="muted">ამ პერიოდში შექმნილი გარიგება არ არის.</p>}
          </section>
          <section className="card">
            <h3>არხები</h3>
            <p className="sub">ჯამი {fmtNum(channelSum.leads)} ლიდი · უკუკავშირი ჯამში არ ემატება.</p>
            <div className="mkt-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={channels.filter((line) => !line.sub)} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="label" width={108} tick={{ fill: "#625a68", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="leads" name="ლიდი" radius={[0, 4, 4, 0]} barSize={14}>
                    {channels.filter((line) => !line.sub).map((line) => <Cell key={line.key} fill={CHANNEL_COLOR[line.key] ?? "#9a9083"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      </div>
    );
  }

  if (tab === "channels") {
    return (
      <section className="card">
        <h3>არხები</h3>
        <p className="sub">ლიდი→გაყიდვა მხოლოდ კოჰორტაა. «მათ შორის უკუკავშირი» website-ის ნაწილია და ჯამში მეორედ არ ემატება. ჯამი: {fmtNum(channelSum.leads)} ლიდი · {fmtNum(channelSum.cohortSold)} კოჰორტის გაყიდვა · {fmtNum(channelSum.contractSold)} ხელშეკრულებით.</p>
        <div className="mkt-scroll">
          <table className="t mkt-table">
            <thead>
              <tr>
                <th>არხი</th><th>ჯგუფი</th><th className="r">ლიდი</th><th className="r">დაჯავშნილი</th>
                <th className="r">გაყიდული (კოჰორტა)</th><th className="r">ლიდი→გაყიდვა</th><th className="r">გაყიდული ხელშ.</th>
              </tr>
            </thead>
            <tbody>
              {channels.map((line) => (
                <tr key={`${line.key}-${line.sub ? "sub" : "row"}`} className={line.sub ? "mkt-sub" : ""}>
                  <td>{line.label}</td>
                  <td>{line.groupLabel}</td>
                  <td className="r">{fmtNum(line.leads)}</td>
                  <td className="r">{fmtNum(line.booked)}</td>
                  <td className="r">{fmtNum(line.cohortSold)}</td>
                  <td className="r">{fmtPct(line.leadToSold)}</td>
                  <td className="r">{fmtNum(line.contractSold)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>ჯამი</td><td />
                <td className="r">{fmtNum(channelSum.leads)}</td>
                <td className="r">{fmtNum(channelSum.booked)}</td>
                <td className="r">{fmtNum(channelSum.cohortSold)}</td>
                <td className="r">{fmtPct(cohortLeadToSold(created))}</td>
                <td className="r">{fmtNum(channelSum.contractSold)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    );
  }

  if (tab === "funnel") {
    const steps = [
      { label: "ლიდი", value: funnel.leads, color: "#058a9c" },
      { label: "დაჯავშნილი", value: funnel.booked, color: "#416ec3" },
      { label: "გაყიდული (კოჰორტა)", value: funnel.cohortSold, color: "#2e7d5e" },
    ];
    const sides = [
      ["წაგებული", funnel.lost],
      ["მათ შორის ნაგავი", funnel.trash],
      ["მომლოდინე", funnel.waitlist],
      ["გაუქმებული", funnel.cancelled],
      ["ღია", funnel.open],
    ] as const;
    return (
      <div className="mkt-split">
        <section className="card">
          <h3>ფანელი</h3>
          <p className="sub">ლიდი→გაყიდვა {fmtPct(funnel.leadToSold)} · ჯავშანი→გაყიდვა {fmtPct(funnel.bookedToSold)}. ორივე კოჰორტაა.</p>
          <div className="mkt-funnel">
            {steps.map((step) => (
              <div key={step.label} className="mkt-funnel-row">
                <span>{step.label}</span>
                <div className="mkt-funnel-track">
                  <div style={{ width: funnel.leads && step.value ? `${Math.max(6, (step.value / funnel.leads) * 100)}%` : "0%", background: step.color }} />
                </div>
                <b className="num">{fmtNum(step.value)}</b>
              </div>
            ))}
          </div>
          <p className="mkt-note">ყველაზე დიდი ვარდნა: {funnel.dropToBooked >= funnel.dropToSold ? `ლიდი → ჯავშანი, ${fmtNum(funnel.dropToBooked)} გარიგება` : `ჯავშანი → გაყიდვა, ${fmtNum(funnel.dropToSold)} გარიგება`}.</p>
          <p className="mkt-note">ხელშეკრულებით გაყიდული: {fmtNum(funnel.contractSold)}. ეს სხვა პოპულაციაა და {fmtNum(funnel.leads)} ლიდზე არ იყოფა.</p>
        </section>
        <section className="card">
          <h3>სტატუსები</h3>
          <p className="sub">წაგებული, მომლოდინე, გაუქმებული და ღია ერთმანეთს არ ფარავს. ნაგავი წაგებულის ნაწილია.</p>
          <ul className="mkt-side">
            {sides.map(([label, value]) => (
              <li key={label}><span>{label}</span><b className="num">{fmtNum(value)}</b></li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  if (tab === "products") {
    return (
      <section className="card">
        <h3>პროექტები</h3>
        <p className="sub">{fmtNum(products.length)} პროექტი · კონვერსია კოჰორტის გაყიდვაა.</p>
        <div className="mkt-scroll">
          <table className="t mkt-table">
            <thead>
              <tr>
                <th>პროექტი</th><th className="r">ლიდი</th><th className="r">დაჯავშნილი</th>
                <th className="r">გაყიდული (კოჰორტა)</th><th className="r">ლიდი→გაყიდვა</th>
                <th className="r">შემოსავალი</th><th className="r">გაყიდული ხელშ.</th>
              </tr>
            </thead>
            <tbody>
              {products.map((row) => (
                <tr key={row.project}>
                  <td>{row.project}</td>
                  <td className="r">{fmtNum(row.leads)}</td>
                  <td className="r">{fmtNum(row.booked)}</td>
                  <td className="r">{fmtNum(row.cohortSold)}</td>
                  <td className="r">{fmtPct(row.leadToSold)}</td>
                  <td className="r">{fmtMoney(row.revenue, "USD")}</td>
                  <td className="r">{fmtNum(row.contractSold)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (tab === "refusal") {
    return (
      <div className="mkt-stack">
        <section className="card">
          <h3>წაგების მიზეზები</h3>
          <p className="sub">სულ {fmtNum(refusal.lostTotal)}. მომლოდინე ({fmtNum(refusal.waitlist)}) აქ არ შედის. ნაგავი ({fmtNum(refusal.trash)}) წაგებულში რჩება. «კარგი ლიდი» (LOSE) წაგებულია.</p>
          {refusal.lost.length ? (
            <div className="mkt-scroll">
              <table className="t mkt-table">
                <thead><tr><th>მიზეზი</th><th className="r">რაოდენობა</th><th className="r">წილი</th></tr></thead>
                <tbody>
                  {refusal.lost.map((row) => (
                    <tr key={row.stageId}>
                      <td>{row.label}</td>
                      <td className="r">{fmtNum(row.count)}</td>
                      <td className="r">{fmtPct(refusal.lostTotal ? row.count / refusal.lostTotal : null)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted">ამ პერიოდში წაგებული გარიგება არ არის.</p>}
        </section>
        <section className="card">
          <h3>გაუქმება</h3>
          <p className="sub">ეტაპები 30, 31 და 19. ეს ბლოკი წაგების მიზეზებს არ ერევა და გაყიდვაშიც არ ითვლება. სულ {fmtNum(refusal.cancelledTotal)}.</p>
          {refusal.cancelled.length ? (
            <ul className="mkt-side">
              {refusal.cancelled.map((row) => (
                <li key={row.stageId}><span>{row.label}</span><b className="num">{fmtNum(row.count)}</b></li>
              ))}
            </ul>
          ) : <p className="muted">ამ პერიოდში გაუქმება არ არის.</p>}
        </section>
      </div>
    );
  }

  if (tab === "lifecycle") {
    return (
      <div className="mkt-stack">
        <p className="mkt-note">ეტაპებს შორის დღეები ამ მონაცემში არ არის. ნაჩვენებია შექმნიდან ჯავშნამდე და შექმნიდან ხელშეკრულებამდე, მხოლოდ კოჰორტაზე.</p>
        <div className="mkt-kpis">
          <Kpi label="სრული ციკლი" value={life.avgCycle == null ? "—" : `${life.avgCycle.toFixed(1)} დღე`} tone="#2e7d5e" foot="გაყიდული კოჰორტა" />
          <Kpi label="შექმნა → ჯავშანი" value={life.avgToBook == null ? "—" : `${life.avgToBook.toFixed(1)} დღე`} tone="#416ec3" foot="სადაც ჯავშნის დროა" />
          <Kpi label="მომლოდინე" value={fmtNum(life.waitlist)} tone="#c47c1a" foot="ცალკე სტატუსი, ციკლის საშუალოში არ შედის" />
          <Kpi label="თარიღის გარეშე გაყიდვა" value={fmtNum(life.soldWithoutDates)} tone="#9a9083" foot="საშუალოში არ შედის" />
        </div>
        <section className="card">
          <h3>სიჩქარე × კოჰორტის გაყიდვა</h3>
          <div className="mkt-speeds">
            {life.speeds.map((bucket) => (
              <article key={bucket.key}>
                <b>{bucket.label}</b>
                <span className="num">{fmtNum(bucket.count)}</span>
                <small>ლიდის {fmtPct(bucket.shareOfLeads)} · გაყიდვის {fmtPct(bucket.shareOfSold)}</small>
              </article>
            ))}
          </div>
        </section>
        <section className="card">
          <h3>არხის მიხედვით</h3>
          <div className="mkt-scroll">
            <table className="t mkt-table">
              <thead>
                <tr>
                  <th>არხი</th><th className="r">ლიდი</th><th className="r">გაყიდული</th><th className="r">მომლოდინე</th>
                  <th className="r">ციკლი, დღე</th><th className="r">ჯავშნამდე, დღე</th>
                </tr>
              </thead>
              <tbody>
                {life.channels.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className="r">{fmtNum(row.leads)}</td>
                    <td className="r">{fmtNum(row.cohortSold)}</td>
                    <td className="r">{fmtNum(row.waitlist)}</td>
                    <td className="r">{row.avgCycle == null ? "—" : row.avgCycle.toFixed(1)}</td>
                    <td className="r">{row.avgToBook == null ? "—" : row.avgToBook.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  const citizenBars = citizenship.rows.filter((row) => row.kind !== "unknown");
  const countryBars = country.rows.filter((row) => row.kind !== "unknown");
  return (
    <div className="mkt-stack">
      <div className="mkt-kpis">
        <Kpi label="მოქალაქეობის შევსება" value={fmtPct(citizenship.fillRate)} tone="#058a9c" foot={`${fmtNum(citizenship.filled)} / ${fmtNum(citizenship.total)}`} />
        <Kpi label="დაუმეპავი მოქალაქეობა" value={fmtNum(citizenship.unmatched)} tone="#c47c1a" foot="«სხვა» — ცნობარში გადასატანი" />
        <Kpi label="ქვეყნის შევსება" value={fmtPct(country.fillRate)} tone="#416ec3" foot="Bitrix-ის enum ID" />
        <Kpi label="დაუმეპავი ქვეყანა" value={fmtNum(country.unmatched)} tone="#b63a32" foot="უცნობი enum ID" />
      </div>
      <div className="mkt-split">
        <section className="card">
          <h3>მოქალაქეობა</h3>
          <p className="sub">თავისუფალი ტექსტი. უცნობი და ცარიელი ({fmtNum(citizenship.unknown)}) გრაფიკს არ ფარავს. კონვერსია კოჰორტის გაყიდვაა.</p>
          <NormChart rows={citizenBars} />
        </section>
        <section className="card">
          <h3>ქვეყანა</h3>
          <p className="sub">ქვეყანა და მოქალაქეობა სხვადასხვა ველია. ქვეყანა enum ID-დან იკითხება.</p>
          <NormChart rows={countryBars} />
        </section>
      </div>
      <section className="card">
        <h3>კონვერსია მოქალაქეობით</h3>
        <div className="mkt-scroll">
          <table className="t mkt-table">
            <thead><tr><th>მოქალაქეობა</th><th className="r">ლიდი</th><th className="r">გაყიდული (კოჰორტა)</th><th className="r">ლიდი→გაყიდვა</th></tr></thead>
            <tbody>
              {citizenship.rows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td className="r">{fmtNum(row.count)}</td>
                  <td className="r">{fmtNum(row.sold)}</td>
                  <td className="r">{fmtPct(row.cvr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <SoonPanel title="ასაკი და სქესი" text="ასაკი და სქესი ჯერ არ არის დაკავშირებული. ამ ბლოკზე ციფრებს არ ვაჩვენებთ." />
    </div>
  );
}

function NormChart({ rows }: { rows: { label: string; count: number; sold: number }[] }) {
  if (!rows.length) return <p className="muted">შევსებული მნიშვნელობა არ არის.</p>;
  const data = rows.slice(0, 8).map((row) => ({ ...row, name: row.label }));
  return (
    <div className="mkt-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={110} tick={{ fill: "#625a68", fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTip />} />
          <Bar dataKey="count" name="ლიდი" fill="#058a9c" radius={[0, 4, 4, 0]} barSize={12} />
          <Bar dataKey="sold" name="გაყიდული (კოჰორტა)" fill="#2e7d5e" radius={[0, 4, 4, 0]} barSize={12} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
