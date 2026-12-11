import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { enrich } from "../../lib/metrics";
import { makeCalendar } from "../../lib/worktime";
import { localDay } from "../../lib/format";
import { GROUP_LABEL, GROUP_ORDER, Group } from "../../lib/types";
import { Alert, Loading, Tabs, useAsync } from "../../components/ui";
import { SalesContext } from "./common";
import { Overview } from "./Overview";
import { DealsTable } from "./DealsTable";
import { Timing } from "./Timing";
import { FunnelView } from "./FunnelView";
import { DealDrawer } from "./DealDrawer";
import { SalesReport } from "./SalesReport";
import { go } from "../../router";

type Tab = "overview" | "deals" | "timing" | "funnel" | "report";

function preset(p: string): [string, string] {
  const today = localDay(Date.now());
  const d = new Date(today + "T00:00:00Z");
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  switch (p) {
    case "month": return [today.slice(0, 8) + "01", today];
    case "prev": { const a = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)); const b = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0)); return [iso(a), iso(b)]; }
    case "30": return [iso(new Date(d.getTime() - 29 * 864e5)), today];
    case "90": return [iso(new Date(d.getTime() - 89 * 864e5)), today];
    case "year": return [today.slice(0, 4) + "-01-01", today];
    default: return ["", ""];
  }
}

export function SalesPage({ tab }: { tab: string }) {
  const [force, setForce] = useState(0);
  const res = useAsync(() => api.salesData(force > 0), [force]);
  const [period, setPeriod] = useState("month");
  const [[from, to], setRange] = useState<[string, string]>(preset("month"));
  const [project, setProject] = useState("");
  const [resp, setResp] = useState("");
  const [source, setSource] = useState("");
  const [channel, setChannel] = useState("");
  const [grp, setGrp] = useState<"" | Group>("");
  const [dealId, setDealId] = useState<number | null>(null);

  const cal = useMemo(() => res.data ? makeCalendar(res.data.settings.work_schedule, res.data.holidays) : null, [res.data]);
  const all = useMemo(() => {
    if (!res.data || !cal) return [];
    performance.mark("sales:enrich-start");
    const r = enrich(res.data, cal);
    performance.mark("sales:enrich-end");
    return r;
  }, [res.data, cal]);
  useEffect(() => { if (res.data) requestAnimationFrame(() => performance.mark("sales:rendered")); }, [res.data]);
  const opts = useMemo(() => {
    const u = (f: (d: typeof all[number]) => string) => [...new Set(all.map(f))].sort((a, b) => a.localeCompare(b, "ka"));
    return { projects: u((d) => d.project), resp: u((d) => d.responsible), sources: u((d) => d.source), channels: u((d) => d.channelLabel) };
  }, [all]);
  // თარიღის გარდა ყველა ფილტრი
  const base = useMemo(() => all.filter((d) => (!project || d.project === project) && (!resp || d.responsible === resp)
    && (!source || d.source === source) && (!channel || d.channelLabel === channel)), [all, project, resp, source, channel]);
  const inRange = (day: string | null) => !!day && (!from || day >= from) && (!to || day <= to);
  // ლიდები / ფანელი — შექმნის თარიღით
  const deals = useMemo(() => base.filter((d) => inRange(localDay(d.createdMs)) && (!grp || d.grp === grp)), [base, from, to, grp]);
  // გაყიდვები — ხელშეკრულების გაფორმების თარიღით, ეტაპი „კონტრაქტი“ ჯგუფში (როგორც Bitrix-ის ანგარიშში)
  const sales = useMemo(() => base.filter((d) => d.grp === "contracted" && inRange(d.contract_date)), [base, from, to]);
  const cancels = useMemo(() => base.filter((d) => inRange(d.contract_cancel_date)), [base, from, to]);

  if (res.loading && !res.data) return <Loading text="მონაცემები იტვირთება…" />;
  if (res.error) return <Alert kind="err">მონაცემების ჩატვირთვა ვერ მოხერხდა: {res.error}</Alert>;
  if (!res.data || !cal) return null;

  const t = (["overview", "deals", "timing", "funnel", "report"].includes(tab) ? tab : "overview") as Tab;
  const anyFilter = project || resp || source || channel || grp;

  return (
    <SalesContext.Provider value={{ data: res.data, cal, all, deals, sales, cancels, openDeal: setDealId }}>
      <div className="page-head">
        <div>
          <h1>გაყიდვები</h1>
          <p className="muted">Bitrix24 · სამუშაო დრო: ორშ–პარ {res.data.settings.work_schedule.start}–{res.data.settings.work_schedule.end} · {sales.length} გაყიდვა · {deals.length} ახალი გარიგება შერჩეულ პერიოდში</p>
        </div>
        <button className="btn sm" onClick={() => setForce((x) => x + 1)}>განახლება</button>
      </div>

      <Tabs<Tab> value={t} onChange={(v) => go(`/sales/${v}`)} items={[["overview", "მიმოხილვა"], ["funnel", "ფანელი"], ["timing", "Lead / Cycle Time"], ["deals", "გარიგებები"], ["report", "Sales რეპორტი"]]} />

      <div className="filters" role="search">
        <select className="input" value={period} aria-label="პერიოდი" onChange={(e) => { setPeriod(e.target.value); if (e.target.value !== "custom") setRange(preset(e.target.value)); }}>
          <option value="month">მიმდინარე თვე</option>
          <option value="prev">წინა თვე</option>
          <option value="30">ბოლო 30 დღე</option>
          <option value="90">ბოლო 90 დღე</option>
          <option value="year">მიმდინარე წელი</option>
          <option value="all">მთელი პერიოდი</option>
          <option value="custom">თარიღები…</option>
        </select>
        {period === "custom" && <>
          <input className="input" type="date" value={from} onChange={(e) => setRange([e.target.value, to])} aria-label="დან" />
          <input className="input" type="date" value={to} onChange={(e) => setRange([from, e.target.value])} aria-label="მდე" />
        </>}
        <Sel label="პროექტი" value={project} set={setProject} options={opts.projects} />
        <Sel label="პასუხისმგებელი" value={resp} set={setResp} options={opts.resp} />
        <Sel label="წყარო" value={source} set={setSource} options={opts.sources} />
        <Sel label="არხი" value={channel} set={setChannel} options={opts.channels} />
        <select className="input" value={grp} onChange={(e) => setGrp(e.target.value as Group | "")} aria-label="ეტაპის ჯგუფი">
          <option value="">ყველა ეტაპი</option>
          {GROUP_ORDER.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
        </select>
        {anyFilter && <button className="btn ghost sm" onClick={() => { setProject(""); setResp(""); setSource(""); setChannel(""); setGrp(""); }}>გასუფთავება ✕</button>}
        <span className="small muted" style={{ marginLeft: "auto" }}>გაყიდვები — ხელშეკრულების გაფორმების თარიღით · ლიდები და ფანელი — შექმნის თარიღით</span>
      </div>

      {t === "overview" && <Overview />}
      {t === "funnel" && <FunnelView />}
      {t === "timing" && <Timing />}
      {t === "deals" && <DealsTable />}
      {t === "report" && <SalesReport />}
      {dealId !== null && <DealDrawer id={dealId} onClose={() => setDealId(null)} />}
    </SalesContext.Provider>
  );
}

function Sel({ label, value, set, options }: { label: string; value: string; set: (v: string) => void; options: string[] }) {
  return (
    <select className="input" value={value} onChange={(e) => set(e.target.value)} aria-label={label} style={{ maxWidth: 210 }}>
      <option value="">{label}: ყველა</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
