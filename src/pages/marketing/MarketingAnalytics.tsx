import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { MonthPicker } from "../../components/MonthPicker";
import { Alert, sortRows, type SortState } from "../../components/ui";
import { api } from "../../lib/api";
import {
  buildCampaigns,
  contractRevenue,
  contractSoldCount,
  contractSoldSplit,
  buildChannels,
  type CampaignLevel,
  type CampaignLine,
  buildFunnel,
  buildLifecycle,
  buildProducts,
  buildRefusal,
  buildWeekly,
  cohortLeadToSold,
  clipAxisLabel,
  countStatus,
  placeCallbackRow,
  sumChannelLines,
  type ChannelLine,
} from "../../lib/marketingAggregate";
import { CHANNEL_COLOR, displayChannelLabel } from "../../lib/marketingChannels";
import { canViewPii } from "../../lib/domain";
import { adaptMarketingDemographics, type MarketingDemographicsView } from "../../lib/marketingDemographics";
import { attributionFlagsReady, canOpenMarketingAnalytics, dealHasAdId, type MarketingDeal } from "../../lib/marketingDeals";
import {
  addDays,
  currentMarketingMonth,
  defaultWeekMonday,
  isPartialMonth,
  marketingMonthGroups,
  monthBounds,
  monthLabel,
  OPEN_COHORT_NOTE,
  previousRange,
  tbilisiToday,
  weekRange,
  weeksOverlappingMonth,
} from "../../lib/marketingPeriod";
import { ANALYTICS_TABS, SOON_ANALYTICS_TABS, SOON_COPY, type AnalyticsTab } from "../../lib/marketingTabs";
import { fmtMoney, fmtNum, fmtPct } from "../../lib/format";
import type { StageNameMap } from "../../lib/digitalSales";
import { axisProps, ChartTip } from "../sales/common";

type Grain = "month" | "week";
type Pack = {
  created: MarketingDeal[];
  contract: MarketingDeal[];
  prevCreated: MarketingDeal[];
  prevContract: MarketingDeal[];
  from: string;
  to: string;
  demographics: MarketingDemographicsView;
};

const KPI_TONE = ["#058a9c", "#416ec3", "#b63a32", "#2e7d5e", "#c47c1a", "#7a5ea7", "#204037", "#24427e"];

export function MarketingAnalytics() {
  const { profile } = useAuth();
  if (!canOpenMarketingAnalytics(profile)) return <div className="empty">ამ ანგარიშზე წვდომა არ გაქვთ.</div>;
  return <AnalyticsBody />;
}

function AnalyticsBody() {
  const nowMonth = currentMarketingMonth();
  const [month, setMonth] = useState(nowMonth);
  const [grain, setGrain] = useState<Grain>("month");
  const [weekMonday, setWeekMonday] = useState(() => defaultWeekMonday(nowMonth));
  const [tab, setTab] = useState<AnalyticsTab>("overview");
  const keyNav = useRef(false);
  const weeks = useMemo(() => weeksOverlappingMonth(month), [month]);

  useEffect(() => {
    if (weeks.length && !weeks.some((week) => week.monday === weekMonday)) setWeekMonday(defaultWeekMonday(month));
  }, [month, weeks, weekMonday]);

  useEffect(() => {
    if (!keyNav.current) return;
    keyNav.current = false;
    document.getElementById(`mkt-tab-${tab}`)?.focus();
  }, [tab]);

  const range = grain === "month" ? monthBounds(month) : weekRange(weekMonday);
  const prev = previousRange(grain, month, weekMonday);
  const [pack, setPack] = useState<{ loading: boolean; data?: Pack; error?: string }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  const request = useRef(0);
  const monthGroups = useMemo(() => marketingMonthGroups(), []);

  useEffect(() => {
    const id = ++request.current;
    setPack((state) => ({ ...state, loading: true, error: undefined }));
    Promise.all([
      api.marketingDeals(range.from, range.to, "created"),
      api.marketingDeals(range.from, range.to, "contract"),
      api.marketingDeals(prev.from, prev.to, "created"),
      api.marketingDeals(prev.from, prev.to, "contract"),
      api.marketingDemographics(range.from, range.to, "created"),
      api.marketingEverActive(range.from, range.to),
    ]).then(([createdRaw, contract, prevCreated, prevContract, demographics, everActive]) => {
      // Trash-ში მყოფი „ოდესმე აქტიურად“ არ ითვლება (GD 18.12.2026).
      const created = everActive ? createdRaw.map((deal) => ({ ...deal, is_active: everActive.has(deal.deal_id) && !deal.is_trash })) : createdRaw;
      if (id !== request.current) return;
      setPack({
        loading: false,
        data: {
          created,
          contract,
          prevCreated,
          prevContract,
          from: range.from,
          to: range.to,
          demographics: adaptMarketingDemographics(demographics),
        },
      });
    }).catch(() => {
      if (id !== request.current) return;
      setPack({ loading: false, error: "unavailable" });
    });
  }, [range.from, range.to, prev.from, prev.to, attempt]);

  const stages = useStageNames();
  const fresh = pack.data && pack.data.from === range.from && pack.data.to === range.to && !pack.loading;
  const partial = grain === "month"
    ? isPartialMonth(month)
    : tbilisiToday() >= weekMonday && tbilisiToday() < addDays(weekMonday, 6);
  const periodLabel = grain === "month" ? monthLabel(month) : (weeks.find((week) => week.monday === weekMonday)?.label ?? weekMonday);
  const soon = SOON_ANALYTICS_TABS.has(tab) ? SOON_COPY[tab as "cost" | "external" | "faq"] : null;

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const ids = ANALYTICS_TABS.map(([id]) => id);
    const index = ids.indexOf(tab);
    const move = (next: number) => {
      event.preventDefault();
      keyNav.current = true;
      setTab(ids[(next + ids.length) % ids.length]);
    };
    if (event.key === "ArrowRight" || event.key === "ArrowDown") move(index + 1);
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") move(index - 1);
    if (event.key === "Home") move(-index);
    if (event.key === "End") move(ids.length - 1 - index);
  };

  return (
    <div className="mkt">
      <div className="mkt-controls">
        <label className="field">
          <span className="hint">თვე</span>
          <MonthPicker className="mkt-month" ariaLabel="თვე" groups={monthGroups} value={month} onChange={setMonth} />
          {month === nowMonth && <span className="mkt-open-note">{OPEN_COHORT_NOTE}</span>}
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
      {partial && <p className="mkt-live">მიმდინარე პერიოდი არასრულია — სრულ წინა პერიოდთან შედარება არ ჩანს.</p>}
      <div className="mkt-pills" role="tablist" aria-label="ანალიტიკის ჩანართები" onKeyDown={onTabKey}>
        {ANALYTICS_TABS.map(([id, label]) => (
          <button
            key={id}
            id={`mkt-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`mkt-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            className={tab === id ? "on" : ""}
            onClick={() => setTab(id)}
          >
            {label}
            {SOON_ANALYTICS_TABS.has(id) && <span className="mkt-mini">მალე</span>}
          </button>
        ))}
      </div>
      <div className="mkt-stage" aria-busy={pack.loading} id={`mkt-panel-${tab}`} role="tabpanel" aria-labelledby={`mkt-tab-${tab}`}>
        {soon && <SoonPanel title={soon.title} text={soon.text} />}
        {!soon && pack.error && <DataRetry onRetry={() => setAttempt((value) => value + 1)} />}
        {!soon && !pack.error && (pack.loading || !fresh) && <div className="mkt-busy" role="status">იტვირთება…</div>}
        {!soon && fresh && pack.data && !attributionFlagsReady([...pack.data.created, ...pack.data.contract]) && (
          <DataRetry onRetry={() => setAttempt((value) => value + 1)} />
        )}
        {!soon && fresh && pack.data && attributionFlagsReady([...pack.data.created, ...pack.data.contract]) && pack.data.created.length === 0 && pack.data.contract.length === 0 && (
          <p className="empty">ამ პერიოდში გარიგება არ არის.</p>
        )}
        {!soon && fresh && pack.data && attributionFlagsReady([...pack.data.created, ...pack.data.contract]) && (pack.data.created.length > 0 || pack.data.contract.length > 0) && (
          <AnalyticsTabs tab={tab} pack={pack.data} stages={stages} grain={grain} compare={!partial} />
        )}
      </div>
    </div>
  );
}

function useStageNames(): StageNameMap | undefined {
  const [names, setNames] = useState<StageNameMap>();
  useEffect(() => {
    let alive = true;
    api.digitalStageNames().then((rows) => { if (alive) setNames(rows); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return names;
}

function SoonPanel({ title, text }: { title: string; text: string }) {
  return (
    <section className="card mkt-soon">
      <div className="mkt-soon-top"><h3>{title}</h3><span className="pill warn">მალე</span></div>
      <p>{text}</p>
    </section>
  );
}

/** KPI ქვედა ხაზი: ცარიელი ნაწილები არ ჩანს, „·“ მხოლოდ ორ არსებულ ნაწილს შორის. */
function Foot({ parts }: { parts: ReactNode[] }) {
  const shown = parts.filter((part) => part !== null && part !== undefined && part !== false && part !== "");
  return <>{shown.map((part, i) => <Fragment key={i}>{i > 0 ? " · " : null}{part}</Fragment>)}</>;
}

/** შედარება მხოლოდ სრულ პერიოდზე; არასრულ პერიოდზე null, რომ „·“ არ დარჩეს. */
function delta(now: number, was: number, compare: boolean): ReactNode {
  return compare ? <Delta now={now} was={was} compare={compare} /> : null;
}

function Delta({ now, was, compare }: { now: number; was: number; compare: boolean }) {
  if (!compare) return null;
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

function MktSortTh({ k, label, sort, setSort, right }: { k: string; label: string; sort: SortState; setSort: (s: SortState) => void; right?: boolean }) {
  const on = sort.key === k;
  return (
    <th className={right ? "sortable r" : "sortable"} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="sort-hit" onClick={() => setSort({ key: k, dir: on ? (sort.dir === 1 ? -1 : 1) : -1 })}>
        {label}{on ? <span aria-hidden="true">{sort.dir === 1 ? " ↑" : " ↓"}</span> : null}
      </button>
    </th>
  );
}

function ScrollTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <p className="mkt-scroll-hint">ცხრილი გვერდით იწევა</p>
      <div className="mkt-scroll" tabIndex={0} role="region" aria-label={label}>{children}</div>
    </>
  );
}

function DataRetry({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert kind="err">
      <span className="mkt-alert-row">
        <span>მონაცემები ჯერ მუშავდება, სცადეთ მოგვიანებით</span>
        <button type="button" className="mkt-retry" onClick={onRetry}>თავიდან ცდა</button>
      </span>
    </Alert>
  );
}

function IdCell({ value, label, masked }: { value: string | null; label: string; masked?: boolean }) {
  if (masked) return <td><span className="mkt-hidden">დამალულია</span></td>;
  const text = value?.trim() ?? "";
  if (!text) return <td>—</td>;
  return (
    <td>
      <span className="mkt-id">
        <span className="mkt-id-text" title={text}>{text}</span>
        <button
          type="button"
          className="mkt-copy"
          aria-label={`კოპირება, ${label}`}
          onClick={() => { void navigator.clipboard?.writeText(text); }}
        >
          კოპირება
        </button>
      </span>
    </td>
  );
}

const CAMPAIGN_LEVELS: [CampaignLevel, string][] = [["campaign", "კამპანია"], ["adset", "ადსეტი"], ["ad", "რეკლამა"]];

function CampaignFunnel({ created, contract }: { created: readonly MarketingDeal[]; contract: readonly MarketingDeal[] }) {
  const [level, setLevel] = useState<CampaignLevel>("campaign");
  const [sort, setSort] = useState<SortState>({ key: "leads", dir: -1 });
  const lines = useMemo(() => buildCampaigns(created, contract, level), [created, contract, level]);
  const campaigns = lines.filter((line) => !line.none);
  const none = lines.find((line) => line.none);
  const rows = sortRows(campaigns, sort, (row, key) => row[key as keyof CampaignLine]);
  const total = lines.reduce((sum, line) => ({ leads: sum.leads + line.leads, active: sum.active + (line.active ?? 0), booked: sum.booked + line.booked, cohortSold: sum.cohortSold + line.cohortSold, contractSold: sum.contractSold + line.contractSold }), { leads: 0, active: 0, booked: 0, cohortSold: 0, contractSold: 0 });
  const showActive = lines.some((line) => line.active !== null);
  const cols = showActive ? 13 : 11;
  const row = (line: CampaignLine) => (
    <tr key={line.key} className={line.none ? "mkt-sub" : ""}>
      <td title={line.name}>{line.name}{level !== "campaign" && !line.none && <div className="small muted">{line.campaign}</div>}</td>
      <td>{line.none ? "—" : line.platform}</td>
      <td className="r">{fmtNum(line.leads)}</td>
      {showActive && <td className="r">{line.active === null ? "—" : fmtNum(line.active)}</td>}
      <td className="r">{fmtNum(line.booked)}</td>
      <td className="r">{fmtNum(line.cohortSold)}</td>
      {showActive && <td className="r">{fmtPct(line.leadToActive)}</td>}
      <td className="r">{fmtPct(line.leadToBooked)}</td>
      <td className="r">{fmtPct(line.bookedToSold)}</td>
      <td className="r"><b>{fmtPct(line.leadToSold)}</b></td>
      <td className="r">{fmtPct(line.lostShare)}</td>
      <td className="r">{fmtNum(line.contractSold)}</td>
      <td className="r">{line.revenue ? fmtMoney(line.revenue) : "—"}</td>
    </tr>
  );
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 20 }}>
        <h3 className="mkt-deals-title" style={{ margin: 0 }}>კამპანიის ძაბრი</h3>
        <div className="seg" role="tablist" aria-label="დონე">
          {CAMPAIGN_LEVELS.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={level === key} className={level === key ? "on" : ""} onClick={() => setLevel(key)}>{label}</button>
          ))}
        </div>
      </div>
      <p className="sub">ლიდი, ჯავშანი და გაყიდვა — ამ პერიოდში შექმნილი ლიდებიდან (კოჰორტა). „ხელშეკრულებით“ — ხელშეკრულების თარიღით, ლიდებზე არ იყოფა. „ოდესმე აქტიური“ — მიაღწია „აქტიურ მოლაპარაკებას“ ან შემდეგ ეტაპს. როგორ წავიკითხოთ: დაბალი ლიდი→აქტიური ან ლიდი→ჯავშანი და მაღალი წაგება/Trash — არასწორი აუდიტორია; კარგი ლიდი→ჯავშანი, მაგრამ დაბალი ჯავშანი→გაყიდვა — შეთავაზება ან დამუშავება; ცოტა ლიდი და მაღალი ლიდი→გაყიდვა — ბიუჯეტის გაზრდის კანდიდატი.</p>
      <ScrollTable label="კამპანიის ძაბრი, ჰორიზონტალურად იწევა">
        <table className="t mkt-table">
          <thead>
            <tr>
              <MktSortTh k="name" label={CAMPAIGN_LEVELS.find(([key]) => key === level)?.[1] ?? "კამპანია"} sort={sort} setSort={setSort} />
              <MktSortTh k="platform" label="არხი" sort={sort} setSort={setSort} />
              <MktSortTh k="leads" label="ლიდი" sort={sort} setSort={setSort} right />
              {showActive && <MktSortTh k="active" label="ოდესმე აქტიური" sort={sort} setSort={setSort} right />}
              <MktSortTh k="booked" label="ოდესმე დაჯავშნილი" sort={sort} setSort={setSort} right />
              <MktSortTh k="cohortSold" label="გაყიდული (კოჰორტა)" sort={sort} setSort={setSort} right />
              {showActive && <MktSortTh k="leadToActive" label="ლიდი→აქტიური" sort={sort} setSort={setSort} right />}
              <MktSortTh k="leadToBooked" label="ლიდი→ჯავშანი" sort={sort} setSort={setSort} right />
              <MktSortTh k="bookedToSold" label="ჯავშანი→გაყიდვა" sort={sort} setSort={setSort} right />
              <MktSortTh k="leadToSold" label="ლიდი→გაყიდვა" sort={sort} setSort={setSort} right />
              <MktSortTh k="lostShare" label="წაგება/Trash %" sort={sort} setSort={setSort} right />
              <MktSortTh k="contractSold" label="გაყიდული ხელშეკრულებით" sort={sort} setSort={setSort} right />
              <MktSortTh k="revenue" label="გაყიდვის ღირებულება" sort={sort} setSort={setSort} right />
            </tr>
          </thead>
          <tbody>
            {rows.map(row)}
            {none && row(none)}
            {!lines.length && <tr><td colSpan={cols} className="empty">ამ პერიოდში ლიდი არ არის</td></tr>}
          </tbody>
          {lines.length > 0 && (
            <tfoot>
              <tr>
                <td><b>ჯამი</b></td><td />
                <td className="r"><b>{fmtNum(total.leads)}</b></td>
                {showActive && <td className="r"><b>{fmtNum(total.active)}</b></td>}
                <td className="r"><b>{fmtNum(total.booked)}</b></td>
                <td className="r"><b>{fmtNum(total.cohortSold)}</b></td>
                {showActive && <td className="r">{fmtPct(total.leads ? total.active / total.leads : null)}</td>}
                <td className="r">{fmtPct(total.leads ? total.booked / total.leads : null)}</td>
                <td className="r">{fmtPct(total.booked ? total.cohortSold / total.booked : null)}</td>
                <td className="r"><b>{fmtPct(total.leads ? total.cohortSold / total.leads : null)}</b></td>
                <td /><td className="r"><b>{fmtNum(total.contractSold)}</b></td><td />
              </tr>
            </tfoot>
          )}
        </table>
      </ScrollTable>
    </>
  );
}

function DealIdTable({ deals }: { deals: readonly MarketingDeal[] }) {
  const { profile } = useAuth();
  const maskLeadIds = !canViewPii(profile);
  const rows = deals.filter(dealHasAdId);
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const slice = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);
  if (!rows.length) return <p className="muted">ამ პერიოდში სარეკლამო იდენტიფიკატორი არ არის.</p>;
  return (
    <>
      <ScrollTable label="გარიგების სარეკლამო იდენტიფიკატორები, ჰორიზონტალურად იწევა">
        <table className="t mkt-table mkt-ids">
          <thead>
            <tr>
              <th>დილი</th>
              <th>არხი</th>
              <th>Meta ლიდის ID</th>
              <th>Google კლიკის ID (gclid)</th>
              <th>Google gbraid</th>
              <th>Meta კამპანიის ID</th>
              <th>Meta ადსეტის ID</th>
              <th>Meta რეკლამის ID</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((deal) => (
              <tr key={deal.deal_id}>
                <td className="num">{deal.deal_id}</td>
                <td>{displayChannelLabel(deal.attr_platform)}</td>
                <IdCell value={deal.meta_lead_id} label="Meta ლიდის ID" masked={maskLeadIds} />
                <IdCell value={deal.gclid} label="Google კლიკის ID (gclid)" masked={maskLeadIds} />
                <IdCell value={deal.gbraid} label="Google gbraid" masked={maskLeadIds} />
                <IdCell value={deal.meta_campaign_id} label="Meta კამპანიის ID" />
                <IdCell value={deal.meta_adset_id} label="Meta ადსეტის ID" />
                <IdCell value={deal.meta_ad_id} label="Meta რეკლამის ID" />
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {rows.length > pageSize && (
        <div className="mkt-pager">
          <button type="button" className="mkt-retry" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>წინა</button>
          <span className="muted">{safePage + 1} / {pages}</span>
          <button type="button" className="mkt-retry" disabled={safePage + 1 >= pages} onClick={() => setPage(safePage + 1)}>შემდეგი</button>
        </div>
      )}
    </>
  );
}

function barLabel(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n !== 0 ? fmtNum(n) : "";
}

function useNarrowViewport() {
  const query = "(max-width: 768px)";
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const apply = () => setNarrow(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return narrow;
}

function EllipsisTick({ x, y, payload }: { x?: number; y?: number; payload?: { value?: unknown } }) {
  const full = String(payload?.value ?? "");
  const shown = clipAxisLabel(full);
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fill="#625a68" fontSize={11}>
      <title>{full}</title>
      {shown}
    </text>
  );
}

function AnalyticsTabs({ tab, pack, stages, grain, compare }: { tab: AnalyticsTab; pack: Pack; stages?: StageNameMap; grain: Grain; compare: boolean }) {
  const { created, contract, prevCreated, prevContract } = pack;
  const totals = useMemo(() => countStatus(created), [created]);
  const prevTotals = useMemo(() => countStatus(prevCreated), [prevCreated]);
  const contractSold = useMemo(() => contractSoldCount(contract), [contract]);
  const prevContractSold = useMemo(() => contractSoldCount(prevContract), [prevContract]);
  const contractRevenueSum = useMemo(() => contractRevenue(contract), [contract]);
  const contractSplit = useMemo(() => contractSoldSplit(contract, pack.from, pack.to), [contract, pack.from, pack.to]);
  const channels = useMemo(() => buildChannels(created, contract), [created, contract]);
  const channelSum = useMemo(() => sumChannelLines(channels), [channels]);
  const funnel = useMemo(() => buildFunnel(created, contract), [created, contract]);
  const trashBooked = useMemo(() => created.filter((deal) => deal.trash_was_booked).length, [created]);
  const products = useMemo(() => buildProducts(created, contract), [created, contract]);
  const refusal = useMemo(() => buildRefusal(created, stages), [created, stages]);
  const life = useMemo(() => buildLifecycle(created), [created]);
  const weekPoints = useMemo(() => buildWeekly(created), [created]);
  const { citizenship, country, citizenshipSold: citizenSold, countrySold } = pack.demographics;
  const leadToSold = cohortLeadToSold(created);
  const [channelSort, setChannelSort] = useState<SortState>({ key: "leads", dir: -1 });
  const [productSort, setProductSort] = useState<SortState>({ key: "leads", dir: -1 });
  const [lostSort, setLostSort] = useState<SortState>({ key: "count", dir: -1 });
  const [lifeSort, setLifeSort] = useState<SortState>({ key: "leads", dir: -1 });
  const [citizenSort, setCitizenSort] = useState<SortState>({ key: "count", dir: -1 });

  if (tab === "overview") {
    const cards: { label: string; value: string; foot: ReactNode }[] = [
      { label: "ლიდი", value: fmtNum(totals.leads), foot: <Foot parts={[compare ? <span className="muted">წინა {fmtNum(prevTotals.leads)}</span> : null, delta(totals.leads, prevTotals.leads, compare)]} /> },
      { label: "ოდესმე დაჯავშნილი", value: fmtNum(totals.booked), foot: <Foot parts={[<>ახლა ჯავშანზე {fmtNum(totals.currentlyBooked)}</>, delta(totals.booked, prevTotals.booked, compare)]} /> },
      { label: "გაყიდული (კოჰორტა)", value: fmtNum(totals.sold), foot: <Foot parts={[<>ლიდი→გაყიდვა {fmtPct(leadToSold)}</>, delta(totals.sold, prevTotals.sold, compare)]} /> },
      { label: "გაყიდული ხელშეკრულებით", value: fmtNum(contractSold), foot: <Foot parts={[delta(contractSold, prevContractSold, compare), `მათ შორის ამ პერიოდის ლიდებიდან ${fmtNum(contractSplit.fresh)}, ძველიდან ${fmtNum(contractSplit.older)}`]} /> },
      { label: "ლიდი → ჯავშანი", value: fmtPct(totals.leads ? totals.booked / totals.leads : null), foot: "კოჰორტა, შექმნის თარიღი" },
      { label: "წაგებული", value: fmtNum(totals.lost), foot: <>მომლოდინის გარეშე · ნაგავი {fmtNum(totals.trash)}</> },
      { label: "მომლოდინე", value: fmtNum(totals.waitlist), foot: "ცალკე სტატუსი, წაგებულში არ შედის" },
      { label: "გაუქმება და ბინის ცვლილება", value: fmtNum(totals.cancelled), foot: "წაგებულსა და გაყიდვაში არ შედის" },
    ];
    const channelBars = channels.filter((line) => !line.sub);
    return (
      <div className="mkt-stack">
        <p className="mkt-note">ლიდი ითვლება შექმნის თარიღით. ლიდი → გაყიდვა მხოლოდ ამ კოჰორტის გაყიდვაა ({fmtNum(totals.sold)} / {fmtNum(totals.leads)}). ხელშეკრულებით გაყიდული ({fmtNum(contractSold)}) ხელშეკრულების თარიღია და სხვა პოპულაციაა.</p>
        <div className="mkt-kpis">
          {cards.map((card, index) => <Kpi key={card.label} {...card} tone={KPI_TONE[index % KPI_TONE.length]} />)}
        </div>
        <div className="mkt-kpis mkt-kpis-2">
          <Kpi label="შემოსავალი (კოჰორტა)" value={fmtMoney(totals.revenue, "USD")} tone="#2e7d5e" foot={<>ხელშეკრულების თარიღით {fmtMoney(contractRevenueSum, "USD")} · USD</>} />
          <Kpi label="ციფრული ლიდი" value={fmtNum(totals.digital)} tone="#058a9c" foot={`Solo (გამორიცხული) ${fmtNum(totals.excluded)} · არხის ჯამს არ ცვლის`} />
        </div>
        <div className="mkt-split">
          <section className="card">
            <h3>{grain === "week" ? "კვირის კოჰორტა" : "კვირეები — შექმნის კვირა"}</h3>
            <p className="sub">გაყიდვა იმ კვირის ლიდების კოჰორტაა, ხელშეკრულების კვირა არა. პირველი და ბოლო კვირა შეიძლება თვის მიღმა გაგრძელდეს და არასრული იყოს.</p>
            {weekPoints.length ? (
              <>
                <div className="mkt-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weekPoints} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#eee7cf" vertical={false} />
                      <XAxis dataKey="label" {...axisProps} />
                      <YAxis {...axisProps} allowDecimals={false} width={32} />
                      <Tooltip content={<ChartTip />} />
                      <Legend />
                      <Bar dataKey="leads" name="ლიდი" fill="#058a9c" radius={[4, 4, 0, 0]}>
                        <LabelList dataKey="leads" position="top" formatter={barLabel} />
                      </Bar>
                      <Bar dataKey="cohortSold" name="გაყიდული (კოჰორტა)" fill="#2e7d5e" radius={[4, 4, 0, 0]}>
                        <LabelList dataKey="cohortSold" position="top" formatter={barLabel} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mkt-values">
                  {weekPoints.map((point) => <li key={point.week}><b>{point.label}</b> ლიდი {fmtNum(point.leads)}, გაყიდული (კოჰორტა) {fmtNum(point.cohortSold)}</li>)}
                </ul>
              </>
            ) : <p className="muted">ამ პერიოდში შექმნილი გარიგება არ არის.</p>}
          </section>
          <section className="card">
            <h3>არხები</h3>
            <p className="sub">ჯამი {fmtNum(channelSum.leads)} ლიდი · უკუკავშირი ჯამში არ ემატება.</p>
            <ChannelBars rows={channelBars} />
            <ul className="mkt-values">
              {channelBars.map((line) => <li key={line.key}><b>{line.label}</b> ლიდი {fmtNum(line.leads)}</li>)}
            </ul>
          </section>
        </div>
      </div>
    );
  }

  if (tab === "channels") {
    const parents = sortRows(channels.filter((line) => !line.sub), channelSort, (row, key) => row[key as keyof ChannelLine]);
    const sub = channels.find((line) => line.sub);
    const placed = placeCallbackRow(parents, sub);
    const ordered = placed.rows;
    const footnote = placed.footnote;
    return (
      <section className="card">
        <h3>არხები</h3>
        <p className="sub">ლიდი — შექმნის თარიღი. ლიდი→გაყიდვა მხოლოდ კოჰორტაა. უკუკავშირი source CALLBACK-ია, არხის მიუხედავად, და ჯამში არ ემატება. ჯამი: {fmtNum(channelSum.leads)} ლიდი · {fmtNum(channelSum.cohortSold)} კოჰორტის გაყიდვა · {fmtNum(channelSum.contractSold)} ხელშეკრულების თარიღით.</p>
        <ScrollTable label="არხების ცხრილი, ჰორიზონტალურად იწევა">
          <table className="t mkt-table">
            <thead>
              <tr>
                <MktSortTh k="label" label="არხი" sort={channelSort} setSort={setChannelSort} />
                <MktSortTh k="groupLabel" label="ჯგუფი" sort={channelSort} setSort={setChannelSort} />
                <MktSortTh k="leads" label="ლიდი" sort={channelSort} setSort={setChannelSort} right />
                <MktSortTh k="booked" label="ოდესმე დაჯავშნილი" sort={channelSort} setSort={setChannelSort} right />
                <MktSortTh k="cohortSold" label="გაყიდული (კოჰორტა)" sort={channelSort} setSort={setChannelSort} right />
                <MktSortTh k="leadToSold" label="ლიდი→გაყიდვა" sort={channelSort} setSort={setChannelSort} right />
                <MktSortTh k="contractSold" label="გაყიდული ხელშეკრულებით" sort={channelSort} setSort={setChannelSort} right />
              </tr>
            </thead>
            <tbody>
              {ordered.map((line) => (
                <tr key={`${line.key}-${line.sub ? "sub" : "row"}`} className={line.sub ? "mkt-sub" : ""}>
                  <td>{line.sub && <span className="sr-only">ქვეჯამი, ჯამში არ შედის. </span>}{line.label}</td>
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
                <td className="r">{fmtPct(leadToSold)}</td>
                <td className="r">{fmtNum(channelSum.contractSold)}</td>
              </tr>
            </tfoot>
          </table>
          {footnote && (
            <table className="t mkt-table mkt-footnote-table">
              <tbody>
                <tr className="mkt-footnote">
                  <td><span className="sr-only">ქვეჯამი, ჯამში არ შედის. </span>{footnote.label}</td>
                  <td />
                  <td className="r">{fmtNum(footnote.leads)}</td>
                  <td className="r">{fmtNum(footnote.booked)}</td>
                  <td className="r">{fmtNum(footnote.cohortSold)}</td>
                  <td className="r">{fmtPct(footnote.leadToSold)}</td>
                  <td className="r">{fmtNum(footnote.contractSold)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </ScrollTable>
        <CampaignFunnel created={created} contract={contract} />
        <details className="mkt-tech">
          <summary className="mkt-deals-title">ტექნიკური: სარეკლამო ID-ები (გადამოწმება, Meta/Google-ში ატვირთვა)</summary>
          <p className="sub">შექმნის კოჰორტა. თითო გარიგების სარეკლამო იდენტიფიკატორები. ჩატვირთვა 1 000 სტრიქონიანი გვერდებით მიდის.</p>
          <DealIdTable deals={created} />
        </details>
      </section>
    );
  }

  if (tab === "funnel") {
    const steps = [
      { label: "ლიდი", value: funnel.leads, color: "#058a9c" },
      { label: "ოდესმე დაჯავშნილი", value: funnel.booked, color: "#416ec3" },
      { label: "გაყიდული", value: funnel.cohortSold, color: "#2e7d5e" },
    ];
    return (
      <div className="mkt-split">
        <section className="card">
          <h3>გამარტივებული ძაბრი</h3>
          <p className="sub">ლიდი → ოდესმე დაჯავშნილი → გაყიდული (შექმნის თვის კოჰორტა)</p>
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
          {trashBooked > 0 && <p className="mkt-note">Trash-ის გამო არ ჩაითვალა „ოდესმე დაჯავშნილში“: {fmtNum(trashBooked)} გარიგება (ახლა Trash-შია, ლიდებში რჩება).</p>}
          <p className="mkt-note">ყველაზე დიდი ვარდნა: {funnel.dropToBooked >= funnel.dropToSold ? `ლიდი → ოდესმე დაჯავშნილი, ${fmtNum(funnel.dropToBooked)} გარიგება` : `ოდესმე დაჯავშნილი → გაყიდული, ${fmtNum(funnel.dropToSold)} გარიგება`}.</p>
          <p className="mkt-note">ხელშეკრულების თარიღით გაყიდული: {fmtNum(funnel.contractSold)} (მათ შორის ამ პერიოდის ლიდებიდან {fmtNum(contractSplit.fresh)}, ძველი ლიდებიდან {fmtNum(contractSplit.older)}). ძაბრი მხოლოდ ამ პერიოდში შექმნილ ლიდებს ითვლის, ამიტომ აქ {fmtNum(funnel.cohortSold)} ჩანს.</p>
        </section>
        <section className="card">
          <h3>სტატუსები</h3>
          <p className="sub">გაყიდული, წაგებული, მომლოდინე, გაუქმება და ღია ერთმანეთს არ ფარავს და ლიდების ჯამია. ნაგავი წაგებულის ნაწილია.</p>
          <ul className="mkt-side">
            <li><span>გაყიდული</span><b className="num">{fmtNum(funnel.cohortSold)}</b></li>
            <li><span>წაგებული</span><b className="num">{fmtNum(funnel.lost)}</b></li>
            <li className="mkt-sub"><span><span className="sr-only">ქვეჯამი. </span>მათ შორის ნაგავი</span><b className="num">{fmtNum(funnel.trash)}</b></li>
            <li><span>მომლოდინე</span><b className="num">{fmtNum(funnel.waitlist)}</b></li>
            <li><span>გაუქმება და ბინის ცვლილება</span><b className="num">{fmtNum(funnel.cancelled)}</b></li>
            <li><span>ღია</span><b className="num">{fmtNum(funnel.open)}</b></li>
          </ul>
        </section>
      </div>
    );
  }

  if (tab === "products") {
    const rows = sortRows(products, productSort, (row, key) => row[key as keyof typeof row]);
    return (
      <section className="card">
        <h3>პროექტები</h3>
        <p className="sub">{fmtNum(products.length)} პროექტი. ლიდი და კოჰორტის გაყიდვა — შექმნის თარიღი. გაყიდული ხელშეკრულებით — ხელშეკრულების თარიღი, ლიდებზე არ იყოფა.</p>
        <ScrollTable label="პროექტების ცხრილი, ჰორიზონტალურად იწევა">
          <table className="t mkt-table">
            <thead>
              <tr>
                <MktSortTh k="project" label="პროექტი" sort={productSort} setSort={setProductSort} />
                <MktSortTh k="leads" label="ლიდი" sort={productSort} setSort={setProductSort} right />
                <MktSortTh k="booked" label="ოდესმე დაჯავშნილი" sort={productSort} setSort={setProductSort} right />
                <MktSortTh k="cohortSold" label="გაყიდული (კოჰორტა)" sort={productSort} setSort={setProductSort} right />
                <MktSortTh k="leadToSold" label="ლიდი→გაყიდვა" sort={productSort} setSort={setProductSort} right />
                <MktSortTh k="revenue" label="შემოსავალი" sort={productSort} setSort={setProductSort} right />
                <MktSortTh k="contractSold" label="გაყიდული ხელშეკრულებით" sort={productSort} setSort={setProductSort} right />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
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
        </ScrollTable>
      </section>
    );
  }

  if (tab === "refusal") {
    const lost = sortRows(refusal.lost, lostSort, (row, key) => row[key as keyof typeof row]);
    return (
      <div className="mkt-stack">
        <section className="card">
          <h3>წაგების მიზეზები</h3>
          <p className="sub">შექმნის თარიღის კოჰორტა. სულ {fmtNum(refusal.lostTotal)}. მომლოდინე ({fmtNum(refusal.waitlist)}) აქ არ შედის. ნაგავი ({fmtNum(refusal.trash)}) წაგებულში რჩება.</p>
          {lost.length ? (
            <ScrollTable label="წაგების მიზეზების ცხრილი, ჰორიზონტალურად იწევა">
              <table className="t mkt-table">
                <thead>
                  <tr>
                    <MktSortTh k="label" label="მიზეზი" sort={lostSort} setSort={setLostSort} />
                    <MktSortTh k="count" label="რაოდენობა" sort={lostSort} setSort={setLostSort} right />
                  </tr>
                </thead>
                <tbody>
                  {lost.map((row) => (
                    <tr key={row.stageId}>
                      <td>{row.label}</td>
                      <td className="r">{fmtNum(row.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          ) : <p className="muted">ამ პერიოდში წაგებული გარიგება არ არის.</p>}
        </section>
        <section className="card">
          <h3>გაუქმება და ბინის ცვლილება</h3>
          <p className="sub">შექმნის თარიღის კოჰორტა. ეს ბლოკი წაგების მიზეზებს არ ერევა და გაყიდვაშიც არ ითვლება. სულ {fmtNum(refusal.cancelledTotal)}.</p>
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
    const rows = sortRows(life.channels, lifeSort, (row, key) => row[key as keyof typeof row]);
    const days = (value: number | null) => (value == null ? "—" : value.toFixed(1));
    return (
      <div className="mkt-stack">
        <p className="mkt-note">შექმნის თარიღიდან ჯავშნამდე და შექმნიდან ხელშეკრულებამდე, მხოლოდ კოჰორტაზე. ეტაპებს შორის დღეები ამ მონაცემში არ არის.</p>
        <div className="mkt-kpis">
          <Kpi label="სრული ციკლი" value={days(life.avgCycle) === "—" ? "—" : `${days(life.avgCycle)} დღე`} tone="#2e7d5e" foot={`მედიანა ${days(life.medianCycle)} დღე`} />
          <Kpi label="შექმნა → ჯავშანი" value={days(life.avgToBook) === "—" ? "—" : `${days(life.avgToBook)} დღე`} tone="#416ec3" foot={`მედიანა ${days(life.medianToBook)} დღე`} />
          <Kpi label="მომლოდინე" value={fmtNum(life.waitlist)} tone="#c47c1a" foot="ცალკე სტატუსი, საშუალოში არ შედის" />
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
          <ScrollTable label="ციკლის ცხრილი, ჰორიზონტალურად იწევა">
            <table className="t mkt-table">
              <thead>
                <tr>
                  <MktSortTh k="label" label="არხი" sort={lifeSort} setSort={setLifeSort} />
                  <MktSortTh k="leads" label="ლიდი" sort={lifeSort} setSort={setLifeSort} right />
                  <MktSortTh k="cohortSold" label="გაყიდული" sort={lifeSort} setSort={setLifeSort} right />
                  <MktSortTh k="waitlist" label="მომლოდინე" sort={lifeSort} setSort={setLifeSort} right />
                  <MktSortTh k="avgCycle" label="საშუალო ციკლი" sort={lifeSort} setSort={setLifeSort} right />
                  <MktSortTh k="medianCycle" label="მედიანა ციკლი" sort={lifeSort} setSort={setLifeSort} right />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className="r">{fmtNum(row.leads)}</td>
                    <td className="r">{fmtNum(row.cohortSold)}</td>
                    <td className="r">{fmtNum(row.waitlist)}</td>
                    <td className="r">{days(row.avgCycle)}</td>
                    <td className="r">{days(row.medianCycle)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </section>
      </div>
    );
  }

  const citizenBars = citizenship.rows.filter((row) => row.kind !== "unknown");
  const countryBars = country.rows.filter((row) => row.kind !== "unknown");
  const citizenRows = sortRows(citizenship.rows, citizenSort, (row, key) => row[key as keyof typeof row]);
  return (
    <div className="mkt-stack">
      <div className="mkt-kpis">
        <Kpi label="მოქალაქეობის შევსება" value={fmtPct(citizenship.fillRate)} tone="#058a9c" foot={`${fmtNum(citizenship.filled)} / ${fmtNum(citizenship.total)} · შექმნის კოჰორტა`} />
        <Kpi label="მოქალაქეობის შევსება, გაყიდული" value={fmtPct(citizenSold.fillRate)} tone="#058a9c" foot={`ივსება ხელშეკრულებისას · ${fmtNum(citizenSold.filled)} / ${fmtNum(citizenSold.total)}`} />
        <Kpi label="დაუმეპავი მოქალაქეობა" value={fmtNum(citizenship.unmatched)} tone="#c47c1a" foot="«სხვა» — ცნობარში გადასატანი" />
        <Kpi label="ქვეყნის შევსება" value={fmtPct(country.fillRate)} tone="#416ec3" foot="Bitrix-ის enum ID" />
        <Kpi label="ქვეყნის შევსება, გაყიდული" value={fmtPct(countrySold.fillRate)} tone="#416ec3" foot={`ივსება ხელშეკრულებისას · ${fmtNum(countrySold.filled)} / ${fmtNum(countrySold.total)}`} />
        <Kpi label="დაუმეპავი ქვეყანა" value={fmtNum(country.unmatched)} tone="#b63a32" foot="უცნობი enum ID" />
      </div>
      <div className="mkt-split">
        <section className="card">
          <h3>მოქალაქეობა</h3>
          <p className="sub">თავისუფალი ტექსტი, შექმნის კოჰორტა. უცნობი ({fmtNum(citizenship.unknown)}) გრაფიკს არ ფარავს. კონვერსია კოჰორტის გაყიდვაა.</p>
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
        <ScrollTable label="მოქალაქეობის ცხრილი, ჰორიზონტალურად იწევა">
          <table className="t mkt-table">
            <thead>
              <tr>
                <MktSortTh k="label" label="მოქალაქეობა" sort={citizenSort} setSort={setCitizenSort} />
                <MktSortTh k="count" label="ლიდი" sort={citizenSort} setSort={setCitizenSort} right />
                <MktSortTh k="sold" label="გაყიდული (კოჰორტა)" sort={citizenSort} setSort={setCitizenSort} right />
                <MktSortTh k="cvr" label="ლიდი→გაყიდვა" sort={citizenSort} setSort={setCitizenSort} right />
              </tr>
            </thead>
            <tbody>
              {citizenRows.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td className="r">{fmtNum(row.count)}</td>
                  <td className="r">{fmtNum(row.sold)}</td>
                  <td className="r">{fmtPct(row.cvr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      </section>
      <SoonPanel title="ასაკი და სქესი" text="ასაკი და სქესი ჯერ არ არის დაკავშირებული. ამ ბლოკზე ციფრებს არ ვაჩვენებთ." />
    </div>
  );
}

function ChannelBars({ rows }: { rows: ChannelLine[] }) {
  const narrow = useNarrowViewport();
  return (
    <div className="mkt-chart mkt-hbar">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={narrow ? { top: 4, right: 44, left: 0, bottom: 4 } : { top: 4, right: 28, left: 8, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={narrow ? 96 : 108} tick={narrow ? EllipsisTick : { fill: "#625a68", fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTip />} />
          <Legend />
          <Bar dataKey="leads" name="ლიდი" fill="#058a9c" radius={[0, 4, 4, 0]} barSize={14}>
            {rows.map((line) => <Cell key={line.key} fill={CHANNEL_COLOR[line.key] ?? "#9a9083"} />)}
            <LabelList dataKey="leads" position="right" formatter={barLabel} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function NormChart({ rows }: { rows: { label: string; count: number; sold: number }[] }) {
  const narrow = useNarrowViewport();
  if (!rows.length) return <p className="muted">შევსებული მნიშვნელობა არ არის.</p>;
  const data = rows.slice(0, 8).map((row) => ({ ...row, name: row.label }));
  return (
    <>
      <div className="mkt-chart mkt-hbar">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={narrow ? { top: 4, right: 44, left: 0, bottom: 4 } : { top: 4, right: 28, left: 8, bottom: 0 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={narrow ? 96 : 110} tick={narrow ? EllipsisTick : { fill: "#625a68", fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip content={<ChartTip />} />
            <Legend />
            <Bar dataKey="count" name="ლიდი" fill="#058a9c" radius={[0, 4, 4, 0]} barSize={12}>
              <LabelList dataKey="count" position="right" formatter={barLabel} />
            </Bar>
            <Bar dataKey="sold" name="გაყიდული (კოჰორტა)" fill="#2e7d5e" radius={[0, 4, 4, 0]} barSize={12}>
              <LabelList dataKey="sold" position="right" formatter={barLabel} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mkt-values">
        {data.map((row) => <li key={row.name}><b>{row.name}</b> ლიდი {fmtNum(row.count)}, გაყიდული (კოჰორტა) {fmtNum(row.sold)}</li>)}
      </ul>
    </>
  );
}
