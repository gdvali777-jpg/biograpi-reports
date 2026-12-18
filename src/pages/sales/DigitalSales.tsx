import { FormEvent, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { MonthPicker } from "../../components/MonthPicker";
import { SourceMultiSelect } from "../../components/SourceMultiSelect";
import { Alert, Drawer, Kpi, Loading, sortRows, useAsync, type SortState } from "../../components/ui";
import { api } from "../../lib/api";
import { canExport } from "../../lib/domain";
import {
  DELTA_TYPE_LABEL,
  MODE_HINT,
  QUALITY_KEYS,
  VELOCITY_BUSINESS_DAY_NOTE,
  applyDigitalFilters,
  buildChannelBlock,
  buildJunkBlock,
  buildKpis,
  buildSourceBlock,
  canCommentDigitalDelta,
  canOpenDigitalSales,
  canRefreezeDigital,
  defaultDigitalMonth,
  deltaBanner,
  filterOptions,
  freezeBadge,
  funnelBreakdown,
  funnelChart,
  junkSheet,
  metricSheet,
  monthLabel,
  qualityChart,
  qualityLabels,
  qualityPercents,
  shareChart,
  trendChart,
  velocityChart,
  type DeltaRow,
  type DigitalMode,
  type DigitalScope,
  type MetricRow,
  type MonthlyKpi,
} from "../../lib/digitalSales";
import { downloadCsv, fmtDateTime, fmtDay, fmtNum, fmtPct } from "../../lib/format";
import { EARLIEST_DATA_MONTH, buildMonthGroups } from "../../lib/monthPicker";
import { axisProps, ChartTip, SERIES } from "./common";
import { BRAND } from "../../lib/brand";
import { SPLIT_STAGE_LABEL, digitalShare, projectSplit, trashDropped, splitInsight, splitTotals, type DigitalMode as SplitMode, type ProjectSplitRow, type SplitCounts, type SplitStage } from "../../lib/digitalSales";

const STAGE_COLOR = ["#d98a80", "#c9594d", "#b63a32", "#7d241f", "#1a1120"];
const QUALITY_COLOR: Record<(typeof QUALITY_KEYS)[number], string> = {
  converted: "#1f5a29",
  active: "#24427e",
  trash: "#b63a32",
  hesndi: "#c9594d",
  other: "#7a4a00",
};

function TrendTip({ active, payload, label }: { active?: boolean; payload?: { dataKey?: string; name?: string; value?: number; payload?: { delta?: number } }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const delta = payload[0]?.payload?.delta ?? 0;
  return (
    <div className="tt">
      <b>{label}{delta > 0 ? ` · Δ ${delta}` : ""}</b>
      {payload.map((item) => <div key={item.dataKey}>{item.name}: {item.value}</div>)}
    </div>
  );
}

function showWhen(iso: string | null): string {
  if (!iso) return "—";
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? fmtDay(iso) : fmtDateTime(iso);
}

function clip(name: string, max = 22): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

function monthOption(month: string, kpi?: MonthlyKpi): string {
  const base = monthLabel(month);
  if (!kpi) return base;
  if (kpi.isReconstructed) return `${base} · აღდგენილი`;
  return kpi.dataSource === "live" ? `${base} · მიმდინარე` : `${base} · დაფრიზული`;
}

export function DigitalSalesReport() {
  const { profile } = useAuth();
  if (!canOpenDigitalSales(profile)) return <div className="empty">ამ ანგარიშზე წვდომა არ გაქვთ.</div>;
  return (
    <div className="digi">
      <DigitalSalesBody />
    </div>
  );
}

function DigitalSalesBody() {
  const { profile } = useAuth();
  const kpis = useAsync(() => api.digitalMonthlyKpis(), []);
  const kpisAll = useAsync(() => api.digitalMonthlyKpisAll(), []);
  const stageNames = useAsync(() => api.digitalStageNames(), []);
  const [month, setMonth] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [mode, setMode] = useState<DigitalMode>("A");
  const [project, setProject] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const [channel, setChannel] = useState("");
  const [scope, setScope] = useState<DigitalScope>("all");
  const dig = scope === "digital";
  const [openDeltas, setOpenDeltas] = useState(false);
  const [funnelView, setFunnelView] = useState<"funnel" | "source" | "channel" | "trend">("funnel");
  const [velocityBy, setVelocityBy] = useState<"channel" | "project">("channel");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (month || kpis.loading) return;
    setMonth(defaultDigitalMonth(kpis.data ?? []));
  }, [month, kpis.loading, kpis.data]);

  const pack = useAsync(async () => (month ? api.digitalMonth(month, live) : null), [month, live]);
  const deltas = useAsync(async () => (month ? api.digitalDeltas(month) : []), [month]);
  const ready = pack.data && pack.data.meta.month === month ? pack.data : null;
  const deals = ready?.deals ?? [];
  const options = useMemo(() => filterOptions(deals), [deals]);
  const filtered = useMemo(() => applyDigitalFilters(deals, { project, sources, channel }), [deals, project, sources, channel]);
  const summary = useMemo(() => buildKpis(filtered, mode, scope), [filtered, mode, scope]);
  const trash = useMemo(() => trashDropped(filtered, mode, scope), [filtered, mode, scope]);
  const sourceRows = useMemo(() => buildSourceBlock(filtered, mode), [filtered, mode]);
  const channelRows = useMemo(() => buildChannelBlock(filtered, mode), [filtered, mode]);
  const junkRows = useMemo(() => buildJunkBlock(filtered, stageNames.data, scope), [filtered, stageNames.data, scope]);
  const qLabels = useMemo(() => qualityLabels(stageNames.data), [stageNames.data]);
  const funnel = useMemo(() => funnelChart(filtered, mode, funnelView === "channel" ? "info" : "source", scope), [filtered, mode, funnelView, scope]);
  const breakdown = useMemo(() => funnelBreakdown(filtered, mode, funnelView === "channel" ? "info" : "source", 8, scope), [filtered, mode, funnelView, scope]);
  const trendAllReady = !!kpisAll.data;
  const trend = useMemo(() => trendChart(kpis.data ?? [], mode, scope, kpisAll.data ?? null), [kpis.data, mode, scope, kpisAll.data]);
  const share = useMemo(() => shareChart(kpis.data ?? []).map((row) => ({ ...row, sharePct: row.share === null ? null : Math.round(row.share * 1000) / 10 })), [kpis.data]);
  const quality = useMemo(() => qualityChart(filtered, 8, scope), [filtered, scope]);
  const velocity = useMemo(() => velocityChart(filtered, velocityBy, scope), [filtered, velocityBy, scope]);
  const banner = deltaBanner(deltas.data ?? []);
  const badge = ready ? freezeBadge(ready.meta) : null;
  const exportOn = canExport(profile);
  const monthGroups = useMemo(() => buildMonthGroups(new Date(), {
    earliest: EARLIEST_DATA_MONTH,
    present: kpis.data?.length ? kpis.data.map((row) => row.month) : undefined,
    valueFor: (key) => `${key}-01`,
    include: month ? [month] : [],
    label: (value) => monthOption(value, (kpis.data ?? []).find((row) => row.month.slice(0, 10) === value.slice(0, 10))),
  }), [kpis.data, month]);

  const chooseMonth = (value: string) => {
    setMonth(value);
    setLive(false);
    setProject("");
    setSources([]);
    setChannel("");
  };

  const refreeze = async () => {
    if (!month || !window.confirm("თვე თავიდან გაიყინოს? ახალი ვერსია ჩაიწერება, ძველი შენახული დარჩება.")) return;
    setBusy("freeze");
    setActionError(null);
    try {
      await api.digitalRefreeze(month);
      pack.reload();
      kpis.reload();
      deltas.reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "გაყინვა ვერ მოხერხდა");
    } finally { setBusy(null); }
  };

  if (!month && kpis.loading) return <Loading text="დიჯიტალ გაყიდვები იტვირთება…" />;

  const modeName = mode === "A" ? "კოჰორტა" : "თვის აქტივობა";
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="filters" role="search">
        <MonthPicker ariaLabel="თვე" groups={monthGroups} value={month ?? ""} onChange={chooseMonth} />
        <select className="input" aria-label="პროექტი" value={project} onChange={(event) => setProject(event.target.value)}>
          <option value="">პროექტი: ყველა</option>
          {options.projects.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="input" aria-label="წყაროს ტიპი" value={scope} onChange={(event) => setScope(event.target.value as DigitalScope)}>
          <option value="all">წყარო: ყველა</option>
          <option value="digital">მხოლოდ დიჯიტალი</option>
        </select>
        <SourceMultiSelect options={options.sources} value={sources} onChange={setSources} />
        <select className="input" aria-label="რა არხით გაიგო" value={channel} onChange={(event) => setChannel(event.target.value)}>
          <option value="">რა არხით გაიგო: ყველა</option>
          {options.channels.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        {(project || sources.length > 0 || channel) && <button className="btn ghost sm" type="button" onClick={() => { setProject(""); setSources([]); setChannel(""); }}>გასუფთავება ✕</button>}
      </div>
      {month && pack.loading && !ready && <p className="small muted" role="status">მონაცემები ახლდება…</p>}
      {!ready && (pack.error || kpis.error) && (
        <Alert kind="err">
          <span>{pack.error || kpis.error}</span>
          <button className="btn sm" type="button" onClick={() => { pack.reload(); kpis.reload(); }}>თავიდან ცდა</button>
        </Alert>
      )}
      {ready && <>
      <div className="digi-head">
        <div className="seg" role="tablist" aria-label="რეჟიმი" title={MODE_HINT}>
          <button type="button" role="tab" className={mode === "A" ? "on" : ""} aria-selected={mode === "A"} onClick={() => setMode("A")}>კოჰორტა</button>
          <button type="button" role="tab" className={mode === "B" ? "on" : ""} aria-selected={mode === "B"} onClick={() => setMode("B")}>თვის აქტივობა</button>
        </div>
        {badge && <span className={`pill digi-badge ${badge.kind === "live" ? "ok" : badge.kind === "reconstructed" ? "warn" : ""}`} title={badge.note ?? badge.detail ?? badge.title}>{badge.title}</span>}
        {badge?.detail && <span className="small muted">{badge.detail}</span>}
        {ready?.meta.hasSnapshot && (
          <div className="seg" role="tablist" aria-label="გაყინული ან მიმდინარე">
            <button type="button" className={!live ? "on" : ""} onClick={() => setLive(false)}>გაყინული</button>
            <button type="button" className={live ? "on" : ""} onClick={() => setLive(true)}>მიმდინარე</button>
          </div>
        )}
        {canRefreezeDigital(profile) && ready?.meta.hasSnapshot && <button className="btn sm" type="button" disabled={busy === "freeze"} onClick={refreeze}>ხელახალი გაყინვა</button>}
      </div>
      <p className="small muted digi-note">{MODE_HINT}</p>
      {badge?.note && <p className="digi-note small" title={badge.note}>{badge.note}</p>}
      {actionError && <Alert kind="err">{actionError}</Alert>}

      {deltas.error ? (
        <Alert kind="err">
          <span>{deltas.error}</span>
          <button className="btn sm" type="button" onClick={() => deltas.reload()}>თავიდან ცდა</button>
        </Alert>
      ) : banner.show && (
        <div className="digi-banner" role="status">
          <p>{banner.text}</p>
          <button className="btn sm" type="button" onClick={() => setOpenDeltas(true)}>ცვლილებების ჟურნალი</button>
        </div>
      )}

      <div className="grid g5 digi-kpis">
        <Kpi tone="accent" label={dig ? "დიჯიტალ ლიდები (C)" : "ლიდები (C)"} value={fmtNum(summary.cDig)} foot={dig ? `${fmtPct(summary.cShare)} სულ ლიდებიდან (${fmtNum(summary.cTotal)})` : "ყველა წყარო"} />
        <Kpi label="დაინტერესებული (D)" value={fmtNum(summary.d)} foot={`${fmtPct(summary.dOfC)} ლიდებიდან · ${modeName}`} />
        <Kpi label="აქტიური (F)" value={fmtNum(summary.f)} foot={`${fmtPct(summary.fOfD)} დაინტერესებულიდან · ${fmtPct(summary.fOfC)} ლიდებიდან`} />
        <Kpi label="დაჯავშნა (H)" value={fmtNum(summary.h)} foot={`${fmtPct(summary.hOfF)} შეხვედრებიდან (H/F) · ${fmtPct(summary.hOfC)} ლიდებიდან (H/C)`} />
        <Kpi tone="dark" label="ხელშეკრულება (J)" value={fmtNum(summary.jDig)} foot={`${fmtPct(summary.jOfH)} ჯავშნებიდან (J/H) · ${fmtPct(summary.jOfC)} ლიდებიდან (J/C) · ${dig ? `წილი ${fmtPct(summary.jShare)} (J დიჯიტალი / J სულ)` : `მათ შორის დიჯიტალი ${fmtNum(summary.jDigital)} (${fmtPct(summary.jShare)})`}`} />
      </div>

      {(trash.d > 0 || trash.f > 0 || trash.h > 0) && (
        <p className="small muted digi-note">Trash-ის გამო არ ჩაითვალა: დაინტერესებული (D) {fmtNum(trash.d)} · აქტიური (F) {fmtNum(trash.f)} · დაჯავშნა (H) {fmtNum(trash.h)}. ეს გარიგებები ახლა Trash-შია (გაყინულ თვეში — გაყინვის მომენტში), ამიტომ ლიდებში (C) და ჯანქის ბლოკში რჩება, ძაბრის შემდეგ ეტაპებზე კი არა.</p>
      )}

      <MetricBlock title="წყარო" nameHeader="წყარო" sub="ციფრული წყაროები ცალკე, მათ შორის უკუკავშირი. D% = D/C, F% H% J% = მაჩვენებელი/D." rows={sourceRows} file="digital-sources" exportOn={exportOn} />
      <MetricBlock title="რა არხით გაიგო" nameHeader="რა არხით გაიგო" sub="არხის ჭრილი წყაროსგან დამოუკიდებელია. ცარიელი არხი — „უცნობი“." rows={channelRows} file="digital-channels" exportOn={exportOn} />
      <ProjectSplitCard deals={filtered} mode={mode} modeName={modeName} />
      <JunkBlock rows={junkRows} exportOn={exportOn} dig={dig} />

      <div className="digi-charts">
        <div className="card">
          <h3>არხის ძაბრი</h3>
          <div className="sub">ლიდი C → დაინტერესებული D → აქტიური F → დაჯავშნა H → ხელშეკრულება J · {modeName}</div>
          <div className="seg" role="tablist" aria-label="ძაბრის ხედი">
            {([["funnel", "ძაბრი"], ["source", "წყარო"], ["channel", "არხი"], ["trend", "თვიური ტრენდი"]] as const).map(([key, label]) => (
              <button key={key} type="button" className={funnelView === key ? "on" : ""} onClick={() => setFunnelView(key)}>{label}</button>
            ))}
          </div>
          <div className="digi-chart" style={{ marginTop: 12, height: funnelView === "source" || funnelView === "channel" ? Math.max(240, breakdown.length * 36 + 24) : 280 }}>
            {funnelView === "trend" ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#eee7cf" vertical={false} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={16} />
                  <YAxis {...axisProps} allowDecimals={false} width={36} />
                  <Tooltip content={<TrendTip />} />
                  <Line dataKey="c" name="C" stroke={STAGE_COLOR[0]} strokeWidth={2} dot={false} />
                  <Line dataKey="d" name="D" stroke={STAGE_COLOR[1]} strokeWidth={2} dot={false} />
                  <Line dataKey="f" name="F" stroke={STAGE_COLOR[2]} strokeWidth={2} dot={false} />
                  <Line dataKey="h" name="H" stroke={STAGE_COLOR[3]} strokeWidth={2} dot={false} />
                  <Line dataKey="j" name="J" stroke={SERIES.primary} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : funnelView === "funnel" ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnel} layout="vertical" margin={{ top: 4, right: 36, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#eee7cf" horizontal={false} />
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis type="category" dataKey="label" {...axisProps} width={128} interval={0} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="value" name="რაოდენობა" radius={[0, 4, 4, 0]} minPointSize={2}>
                    {funnel.map((step, index) => <Cell key={step.key} fill={STAGE_COLOR[index]} />)}
                    <LabelList dataKey="value" position="right" style={{ fill: "#1a1120", fontSize: 12, fontWeight: 700 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : breakdown.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdown.map((row) => ({ ...row, label: clip(row.name) }))} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#eee7cf" horizontal={false} />
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis type="category" dataKey="label" {...axisProps} width={108} interval={0} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="c" name="C" fill={STAGE_COLOR[0]} />
                  <Bar dataKey="d" name="D" fill={STAGE_COLOR[1]} />
                  <Bar dataKey="f" name="F" fill={STAGE_COLOR[2]} />
                  <Bar dataKey="h" name="H" fill={STAGE_COLOR[3]} />
                  <Bar dataKey="j" name="J" fill={SERIES.primary} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="muted">{dig ? "ამ ჭრილში დიჯიტალ სტრიქონი არ არის." : "ამ ჭრილში სტრიქონი არ არის."}</p>}
          </div>
          {funnelView === "funnel" && <div className="legend">{funnel.slice(1).map((step) => <span key={step.key}>{step.label}: {fmtPct(step.pctOfPrev)} წინადან</span>)}</div>}
          {funnelView === "trend" && <div className="legend">{!dig && !trendAllReady && <span>თვიური ტრენდი ჯერ მხოლოდ დიჯიტალ ლიდებს აჩვენებს (გაყინული თვიური KPI).</span>}<span>ღია თვე მონიშნულია „ღია“-თ. Δ ბეჯი ტრენდის წერტილზე ჩანს, თუ გაყინვის შემდეგ დელტაა.</span></div>}
        </div>

        <div className="card">
          <h3>Digital Share</h3>
          <div className="sub">თვეების მიხედვით · J დიჯიტალი / J სულ. ტრენდი ფილტრს არ ემორჩილება — ეს თვიური KPI-ია.</div>
          <div className="digi-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={share} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke="#eee7cf" vertical={false} />
                <XAxis dataKey="label" {...axisProps} minTickGap={16} />
                <YAxis yAxisId="n" {...axisProps} allowDecimals={false} width={32} />
                <YAxis yAxisId="p" orientation="right" {...axisProps} width={36} tickFormatter={(value: number) => `${value}%`} />
                <Tooltip content={<ChartTip />} />
                <Bar yAxisId="n" dataKey="jDig" name="J დიჯიტალი" fill={SERIES.accent} radius={[3, 3, 0, 0]} />
                <Bar yAxisId="n" dataKey="jTotal" name="J სულ" fill={SERIES.primary} radius={[3, 3, 0, 0]} />
                <Line yAxisId="p" dataKey="sharePct" name="წილი %" stroke="#7a4a00" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h3>ლიდების ხარისხი და დაკარგვის მიზეზები</h3>
          <div className="sub">{dig ? "დიჯიტალ ლიდები" : "ლიდები"} წყაროების მიხედვით · 100% სტეკი. Trash, მიიღო ზოგადი ინფორმაცია და სხვა ჯანქი ცალკეა.</div>
          <div className="digi-chart" style={{ height: Math.max(240, quality.length * 32 + 36) }}>
            {quality.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={quality.map((row) => ({ name: clip(row.name), ...qualityPercents(row) }))} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#eee7cf" horizontal={false} />
                  <XAxis type="number" {...axisProps} domain={[0, 100]} tickFormatter={(value: number) => `${value}%`} />
                  <YAxis type="category" dataKey="name" {...axisProps} width={108} interval={0} />
                  <Tooltip content={<ChartTip fmt={(value: number) => `${value.toFixed(1)}%`} />} />
                  <Legend />
                  {QUALITY_KEYS.map((key) => <Bar key={key} dataKey={key} name={qLabels[key]} stackId="q" fill={QUALITY_COLOR[key]} />)}
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="muted">{dig ? "ამ თვეში დიჯიტალ ლიდი არ არის." : "ამ თვეში ლიდი არ არის."}</p>}
          </div>
        </div>

        <div className="card">
          <h3>გაყიდვის სიჩქარე</h3>
          <div className="sub">{dig ? "დიჯიტალ ხელშეკრულებები" : "ხელშეკრულებები"} · მედიანა დღეებში. ჯავშნის გარეშე გაყიდვა lead→booking-ში არ შედის.</div>
          <div className="seg" role="tablist" aria-label="სიჩქარის ჭრილი">
            <button type="button" className={velocityBy === "channel" ? "on" : ""} onClick={() => setVelocityBy("channel")}>არხით</button>
            <button type="button" className={velocityBy === "project" ? "on" : ""} onClick={() => setVelocityBy("project")}>პროექტით</button>
          </div>
          <div className="digi-chart" style={{ marginTop: 12, height: Math.max(200, velocity.length * 36 + 24) }}>
            {velocity.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={velocity.map((row) => ({ name: clip(row.name), lead: row.leadToBooking.median, book: row.bookingToContract.median }))} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#eee7cf" horizontal={false} />
                  <XAxis type="number" {...axisProps} />
                  <YAxis type="category" dataKey="name" {...axisProps} width={108} interval={0} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="lead" name="ლიდი → ჯავშანი" fill={SERIES.accent} />
                  <Bar dataKey="book" name="ჯავშანი → ხელშეკრულება" fill={SERIES.primary} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="muted">{dig ? "ამ თვეში დიჯიტალ ხელშეკრულება არ არის." : "ამ თვეში ხელშეკრულება არ არის."}</p>}
          </div>
          <p className="small muted digi-note">{VELOCITY_BUSINESS_DAY_NOTE}</p>
          {velocity.length > 0 && (
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>{velocityBy === "channel" ? "არხი" : "პროექტი"}</th><th className="r">n</th><th className="r">ლიდი→ჯავშანი</th><th className="r">ჯავშანი→ხელშ.</th><th className="r">ლიდი→ხელშ.</th></tr></thead>
                <tbody>
                  {velocity.map((row) => (
                    <tr key={row.name}>
                      <td>{row.name}</td>
                      <td className="r">{row.n}</td>
                      <td className="r">{fmtNum(row.leadToBooking.median, 1)} <span className="muted">/ საშ. {fmtNum(row.leadToBooking.average, 1)}</span></td>
                      <td className="r">{fmtNum(row.bookingToContract.median, 1)} <span className="muted">/ საშ. {fmtNum(row.bookingToContract.average, 1)}</span></td>
                      <td className="r">{fmtNum(row.leadToContract.median, 1)}{row.leadToContract.negative ? ` · უარყ. ${row.leadToContract.negative}` : ""}{row.leadToContract.outliers ? ` · outlier ${row.leadToContract.outliers}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {openDeltas && (
        <Drawer onClose={() => setOpenDeltas(false)}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>გაყინვის შემდეგი ცვლილებები</h2>
            <button className="btn sm" type="button" onClick={() => setOpenDeltas(false)}>დახურვა</button>
          </div>
          <p className="muted">სკანირება ღამის შემოწმების დროა. ცვლილება ეტაპების ისტორიის დროა, თუ ჩანს.</p>
          <div className="digi-delta">
            {deltas.error ? <Alert kind="err">{deltas.error}</Alert> : (deltas.data ?? []).map((row) => (
              <article key={row.id} className="card">
                <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <b>#{row.dealId}</b>
                  <span className="pill">{DELTA_TYPE_LABEL[row.changeType] ?? row.changeType}</span>
                </div>
                <p className="small" style={{ margin: "8px 0" }}>სკანირება: {showWhen(row.detectedAt)} · ცვლილება: {showWhen(row.changedAt)}</p>
                <p style={{ marginTop: 0 }}>{row.autoComment}</p>
                <DeltaEditor row={row} canEdit={canCommentDigitalDelta(profile)} onSaved={() => deltas.reload()} />
              </article>
            ))}
            {!deltas.error && !deltas.data?.length && <p className="empty">ამ თვეში ცვლილება არ არის.</p>}
          </div>
        </Drawer>
      )}
      </>}
    </div>
  );
}

function DigiSortTh({ k, label, sort, setSort, right }: { k: string; label: string; sort: SortState; setSort: (s: SortState) => void; right?: boolean }) {
  const on = sort.key === k;
  return (
    <th className={right ? "sortable r" : "sortable"} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="sort-hit" onClick={() => setSort({ key: k, dir: on ? (sort.dir === 1 ? -1 : 1) : -1 })}>
        {label}{on ? <span aria-hidden="true">{sort.dir === 1 ? " ↑" : " ↓"}</span> : null}
      </button>
    </th>
  );
}

function MetricBlock({ title, nameHeader, sub, rows, file, exportOn }: { title: string; nameHeader: string; sub: string; rows: MetricRow[]; file: string; exportOn: boolean }) {
  const [sort, setSort] = useState<SortState>({ key: "c", dir: -1 });
  const [otherOpen, setOtherOpen] = useState(true);
  const get = (row: MetricRow, key: string) => (key === "name" ? row.name : row[key as keyof MetricRow]);
  const digital = sortRows(rows.filter((row) => row.kind === "row" && row.section === "digital"), sort, get);
  const other = sortRows(rows.filter((row) => row.kind === "row" && row.section === "other"), sort, get);
  const subtotal = rows.find((row) => row.kind === "subtotal");
  const total = rows.find((row) => row.kind === "total");
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        {exportOn && <button className="btn sm" type="button" onClick={() => downloadCsv(`${file}.csv`, metricSheet(rows))}>CSV</button>}
      </div>
      <div className="sub">{sub}</div>
      <div className="table-wrap">
        <table className="t digi-metrics">
          <thead><tr>
            <DigiSortTh k="name" label={nameHeader} sort={sort} setSort={setSort} />
            <DigiSortTh k="c" label="ლიდები (C)" sort={sort} setSort={setSort} right />
            <DigiSortTh k="d" label="დაინტერესებული (D)" sort={sort} setSort={setSort} right />
            <DigiSortTh k="dPct" label="D%" sort={sort} setSort={setSort} right />
            <DigiSortTh k="f" label="აქტიური (F)" sort={sort} setSort={setSort} right />
            <DigiSortTh k="fPct" label="F%" sort={sort} setSort={setSort} right />
            <DigiSortTh k="h" label="დაჯავშნა (H)" sort={sort} setSort={setSort} right />
            <DigiSortTh k="hPct" label="H%" sort={sort} setSort={setSort} right />
            <DigiSortTh k="j" label="ხელშეკრულება (J)" sort={sort} setSort={setSort} right />
            <DigiSortTh k="jPct" label="J%" sort={sort} setSort={setSort} right />
          </tr></thead>
          <tbody>
            {digital.map((row) => <MetricTr key={row.key} row={row} />)}
            {subtotal && <MetricTr row={subtotal} />}
            {other.length > 0 && (
              <tr>
                <td colSpan={10}>
                  <button className="btn ghost sm" type="button" onClick={() => setOtherOpen((open) => !open)}>{otherOpen ? "დამალე" : "აჩვენე"} სხვა / უცნობი ({other.length})</button>
                </td>
              </tr>
            )}
            {otherOpen && other.map((row) => <MetricTr key={row.key} row={row} />)}
            {total && <MetricTr row={total} />}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MetricTr({ row }: { row: MetricRow }) {
  const cls = row.kind === "subtotal" ? "digi-sub" : row.kind === "total" ? "digi-total" : row.name === "უკუკავშირი" ? "digi-callback" : "";
  return (
    <tr className={cls}>
      <td className="digi-name">{row.name}{row.note && <div className="small">{row.note}</div>}</td>
      <td className="r">{fmtNum(row.c)}</td>
      <td className="r">{fmtNum(row.d)}</td>
      <td className="r">{fmtPct(row.dPct)}</td>
      <td className="r">{fmtNum(row.f)}</td>
      <td className="r">{fmtPct(row.fPct)}</td>
      <td className="r">{fmtNum(row.h)}</td>
      <td className="r">{fmtPct(row.hPct)}</td>
      <td className="r">{fmtNum(row.j)}</td>
      <td className="r">{fmtPct(row.jPct)}</td>
    </tr>
  );
}

function JunkBlock({ rows, exportOn, dig = true }: { rows: ReturnType<typeof buildJunkBlock>; exportOn: boolean; dig?: boolean }) {
  const [sort, setSort] = useState<SortState>({ key: "count", dir: -1 });
  const body = sortRows(rows.filter((row) => row.kind === "row"), sort, (row, key) => row[key as "name" | "count" | "pctOfDigital"]);
  const total = rows.find((row) => row.kind === "total");
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>დაჯანქული ლიდები</h3>
        {exportOn && <button className="btn sm" type="button" onClick={() => downloadCsv("digital-junk.csv", junkSheet(rows))}>CSV</button>}
      </div>
      <div className="sub">{dig ? "დიჯიტალ ლიდები ჯანქის ეტაპზე. პროცენტი დიჯიტალ ლიდების (C) მიმართ." : "ლიდები ჯანქის ეტაპზე. პროცენტი ყველა ლიდის (C) მიმართ."}</div>
      <div className="table-wrap">
        <table className="t">
          <thead><tr>
            <DigiSortTh k="name" label="ეტაპი" sort={sort} setSort={setSort} />
            <DigiSortTh k="count" label="რაოდენობა" sort={sort} setSort={setSort} right />
            <DigiSortTh k="pctOfDigital" label={dig ? "% დიჯიტალ ლიდებიდან" : "% ლიდებიდან"} sort={sort} setSort={setSort} right />
          </tr></thead>
          <tbody>
            {body.map((row) => (
              <tr key={row.key}><td>{row.name}</td><td className="r">{fmtNum(row.count)}</td><td className="r">{fmtPct(row.pctOfDigital)}</td></tr>
            ))}
            {total && <tr className="digi-total"><td>{total.name}</td><td className="r">{fmtNum(total.count)}</td><td className="r">{fmtPct(total.pctOfDigital)}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DeltaEditor({ row, canEdit, onSaved }: { row: DeltaRow; canEdit: boolean; onSaved: () => void }) {
  const [text, setText] = useState(row.manualComment ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.digitalSetDeltaComment(row.id, text);
      onSaved();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "შენახვა ვერ მოხერხდა");
    } finally { setBusy(false); }
  };
  if (!canEdit) return <p className="small" style={{ marginBottom: 0 }}>კომენტარი: {row.manualComment || "—"}</p>;
  return (
    <form onSubmit={save} className="stack" style={{ gap: 8 }}>
      <textarea className="input" maxLength={2000} rows={2} value={text} aria-label={`კომენტარი ${row.dealId}`} onChange={(event) => setText(event.target.value)} />
      <button className="btn sm primary" type="submit" disabled={busy}>შენახვა</button>
      {err && <span className="small">{err}</span>}
    </form>
  );
}

// ------------------------------------------------------------------ პროექტები: დიჯიტალი / არა-დიჯიტალი

const SPLIT_COLOR = { digital: BRAND.red, nonDigital: BRAND.black, other: "#d9d1b8" } as const;

function ProjectSplitCard({ deals, mode, modeName }: { deals: Parameters<typeof projectSplit>[0]; mode: SplitMode; modeName: string }) {
  const [stage, setStage] = useState<SplitStage>("j");
  const rows = useMemo(() => projectSplit(deals, mode, stage), [deals, mode, stage]);
  const totals = splitTotals(rows);
  const stageWord = stage === "c" ? "ლიდების" : stage === "h" ? "ჯავშნების" : "გაყიდვების";
  return (
    <div className="card">
      <h3>პროექტები: დიჯიტალი და არა-დიჯიტალი</h3>
      <div className="sub">თითო პროექტში რა წილი მოდის დიჯიტალიდან — წყაროს და „რა არხით გაიგო“ ჭრილით · {modeName}. წილი ითვლება ცნობილ კლასიფიკაციაში (უცნობი მნიშვნელში არ შედის).</div>
      <div className="row" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <div className="seg" role="tablist" aria-label="ეტაპი">
          {(["c", "h", "j"] as SplitStage[]).map((key) => <button key={key} type="button" className={stage === key ? "on" : ""} onClick={() => setStage(key)}>{SPLIT_STAGE_LABEL[key]}</button>)}
        </div>
        <div className="legend" style={{ margin: 0 }}>
          <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: SPLIT_COLOR.digital, marginRight: 4 }} />დიჯიტალი</span>
          <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: SPLIT_COLOR.nonDigital, marginRight: 4 }} />არა-დიჯიტალი</span>
          <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: SPLIT_COLOR.other, marginRight: 4 }} />უცნობი / გამორიცხული</span>
        </div>
      </div>
      {!rows.length ? <p className="muted" style={{ marginTop: 12 }}>ამ ეტაპზე გარიგება არ არის.</p> : (
        <>
          <div className="grid g2" style={{ marginTop: 14 }}>
            <SplitBars title="წყაროს მიხედვით" rows={rows} cut="source" stageWord={stageWord} />
            <SplitBars title="„რა არხით გაიგო“-ს მიხედვით" rows={rows} cut="info" stageWord={stageWord} />
          </div>
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="t">
              <thead>
                <tr><th rowSpan={2}>პროექტი</th><th className="r" rowSpan={2}>სულ</th><th colSpan={4} style={{ textAlign: "center" }}>წყარო</th><th colSpan={4} style={{ textAlign: "center" }}>არხი</th></tr>
                <tr><th className="r">დიჯ.</th><th className="r">არა-დიჯ.</th><th className="r">უცნ.</th><th className="r">დიჯ. %</th><th className="r">დიჯ.</th><th className="r">არა-დიჯ.</th><th className="r">უცნ.</th><th className="r">დიჯ. %</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => <SplitTr key={row.project} name={row.project} total={row.total} source={row.source} info={row.info} muted={row.generic} />)}
                <SplitTr name="სულ" total={totals.total} source={totals.source} info={totals.info} strong />
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function SplitBars({ title, rows, cut, stageWord }: { title: string; rows: ProjectSplitRow[]; cut: "source" | "info"; stageWord: string }) {
  const ins = splitInsight(rows, cut);
  const totals = splitTotals(rows)[cut];
  const all = totals.digital + totals.nonDigital + totals.other;
  return (
    <div>
      <h4 style={{ margin: "0 0 4px" }}>{title}</h4>
      <p className="small" style={{ margin: "0 0 10px" }}>
        {ins.share === null ? "კლასიფიცირებული გარიგება არ არის." : <>{stageWord} <b>{fmtPct(ins.share)}</b> დიჯიტალია.</>}
        {ins.top && <> უმაღლესი — {ins.top.project} {fmtPct(ins.top.share)}</>}
        {ins.bottom && <>, დაბალი — {ins.bottom.project} {fmtPct(ins.bottom.share)}</>}
        {(ins.top || ins.bottom) && "."}
        {totals.other > 0 && <span className="muted"> უცნობი / გამორიცხული: {totals.other} ({fmtPct(all ? totals.other / all : null)}).</span>}
      </p>
      <div role="list">
        {rows.map((row) => {
          const c = row[cut];
          const n = c.digital + c.nonDigital + c.other;
          const share = digitalShare(c);
          return (
            <div key={row.project} role="listitem" title={`${row.project}: დიჯიტალი ${c.digital} · არა-დიჯიტალი ${c.nonDigital} · უცნობი ${c.other}`}
              style={{ display: "grid", gridTemplateColumns: "minmax(90px, 150px) 1fr 92px", gap: 10, alignItems: "center", padding: "4px 0", opacity: row.generic ? 0.55 : 1 }}>
              <span className="small" style={{ fontWeight: row.generic ? 400 : 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.project}</span>
              <span style={{ display: "flex", height: 16, borderRadius: 4, overflow: "hidden", background: "var(--bl-warm-200)" }}>
                {(["digital", "nonDigital", "other"] as const).map((k) => c[k] > 0 && (
                  <span key={k} style={{ width: `${(c[k] / n) * 100}%`, background: SPLIT_COLOR[k], borderRight: "2px solid var(--surface)" }} />
                ))}
              </span>
              <span className="small num" style={{ textAlign: "right", whiteSpace: "nowrap" }}><b style={{ color: SPLIT_COLOR.digital }}>{share === null ? "—" : fmtPct(share)}</b> <span className="muted">· {n}</span></span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SplitTr({ name, total, source, info, muted, strong }: { name: string; total: number; source: SplitCounts; info: SplitCounts; muted?: boolean; strong?: boolean }) {
  const style = strong ? { fontWeight: 700 } : muted ? { color: "var(--text-2)" } : undefined;
  return (
    <tr style={style}>
      <td>{name}</td><td className="r">{total}</td>
      <td className="r">{source.digital}</td><td className="r">{source.nonDigital}</td><td className="r">{source.other}</td><td className="r">{fmtPct(digitalShare(source))}</td>
      <td className="r">{info.digital}</td><td className="r">{info.nonDigital}</td><td className="r">{info.other}</td><td className="r">{fmtPct(digitalShare(info))}</td>
    </tr>
  );
}
