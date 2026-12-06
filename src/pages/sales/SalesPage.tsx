import { useMemo, useState } from "react";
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
import { go } from "../../router";

type Tab = "overview" | "deals" | "timing" | "funnel";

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
  const [period, setPeriod] = useState("year");
  const [[from, to], setRange] = useState<[string, string]>(preset("year"));
  const [project, setProject] = useState("");
  const [resp, setResp] = useState("");
  const [source, setSource] = useState("");
  const [channel, setChannel] = useState("");
  const [grp, setGrp] = useState<"" | Group>("");
  const [dealId, setDealId] = useState<number | null>(null);

  const cal = useMemo(() => res.data ? makeCalendar(res.data.settings.work_schedule, res.data.holidays) : null, [res.data]);
  const all = useMemo(() => (res.data && cal ? enrich(res.data, cal) : []), [res.data, cal]);
  const opts = useMemo(() => {
    const u = (f: (d: typeof all[number]) => string) => [...new Set(all.map(f))].sort((a, b) => a.localeCompare(b, "ka"));
    return { projects: u((d) => d.project), resp: u((d) => d.responsible), sources: u((d) => d.source), channels: u((d) => d.channelLabel) };
  }, [all]);
  const deals = useMemo(() => all.filter((d) => {
    const day = localDay(d.createdMs);
    return (!from || day >= from) && (!to || day <= to) && (!project || d.project === project) && (!resp || d.responsible === resp)
      && (!source || d.source === source) && (!channel || d.channelLabel === channel) && (!grp || d.grp === grp);
  }), [all, from, to, project, resp, source, channel, grp]);

  if (res.loading && !res.data) return <Loading text="მონაცემები იტვირთება…" />;
  if (res.error) return <Alert kind="err">მონაცემების ჩატვირთვა ვერ მოხერხდა: {res.error}</Alert>;
  if (!res.data || !cal) return null;

  const t = (["overview", "deals", "timing", "funnel"].includes(tab) ? tab : "overview") as Tab;
  const anyFilter = project || resp || source || channel || grp;

  return (
    <SalesContext.Provider value={{ data: res.data, cal, all, deals, openDeal: setDealId }}>
      <div className="page-head">
        <div>
          <h1>გაყიდვები</h1>
          <p className="muted">Bitrix24 · სამუშაო დრო: ორშ–პარ {res.data.settings.work_schedule.start}–{res.data.settings.work_schedule.end} · {deals.length} გარიგება შერჩეულ პერიოდში</p>
        </div>
        <button className="btn sm" onClick={() => setForce((x) => x + 1)}>განახლება</button>
      </div>

      <Tabs<Tab> value={t} onChange={(v) => go(`/sales/${v}`)} items={[["overview", "მიმოხილვა"], ["funnel", "ფანელი"], ["timing", "Lead / Cycle Time"], ["deals", "გარიგებები"]]} />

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
        <span className="small muted" style={{ marginLeft: "auto" }}>თარიღი = გარიგების შექმნის თარიღი</span>
      </div>

      {t === "overview" && <Overview />}
      {t === "funnel" && <FunnelView />}
      {t === "timing" && <Timing />}
      {t === "deals" && <DealsTable />}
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
