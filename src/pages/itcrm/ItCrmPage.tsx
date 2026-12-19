import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { Alert, Kpi, Loading, Tabs, useAsync } from "../../components/ui";
import { api } from "../../lib/api";
import { canExport, canManageUsers, canSeeReport } from "../../lib/domain";
import { downloadCsv, downloadExcel } from "../../lib/format";
import { go } from "../../router";
import { ChartTip, axisProps } from "../sales/common";
import { ApartmentCheckReport } from "./ApartmentCheck";
import { APARTMENT_CHECK_REPORT_KEY } from "../../lib/apartmentCheck";
import {
  CRM_QUALITY_REPORT_KEY, EMPTY_QUALITY_FILTERS, QUALITY_PROJECT_OPTIONS, bandTone, dupShare, fieldRowsForExport, fieldStats, fmtInt, fmtPct,
  qualityBands, qualityKpi, sectionFields, sectionStats, setQualityFilter, sortFieldRows,
  type Decision, type FieldStat, type QualityFilters, type QualityPayload, type SectionField, type SectionStat,
} from "../../lib/crmQuality";

type Tab = "d1" | "r1" | "secd" | "secc" | "d3";
const TABS: [Tab, string][] = [
  ["d1", "D1 · ველების შევსება"],
  ["r1", "R1 · ველების რეპორტი"],
  ["secd", "R1 · დილის სექციები"],
  ["secc", "R1 · კონტაქტის სექციები"],
  ["d3", "D3 · დუბლიკატები"],
];
const MONTHS = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
const TONE: Record<string, string> = { bad: "var(--crit)", warn: "var(--warn)", ok: "var(--good)", none: "var(--line)" };
const DECISION_TONE: Partial<Record<Decision, string>> = { "უქმდება": "var(--crit)", "კანდიდატი": "var(--warn)", "რჩება": "var(--good)" };
const dateKa = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("ka-GE", { timeZone: "Asia/Tbilisi", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export function ItCrmPage({ tab }: { tab: string }) {
  const { profile } = useAuth();
  const allowed = canSeeReport(profile, CRM_QUALITY_REPORT_KEY);
  const aptAllowed = canSeeReport(profile, APARTMENT_CHECK_REPORT_KEY);
  const t = (TABS.some(([k]) => k === tab) ? tab : "d1") as Tab;
  if (aptAllowed && (tab === "apts" || !allowed)) return <ReportSwitch quality={allowed} current="apts"><ApartmentCheckReport /></ReportSwitch>;
  if (!allowed) {
    return (
      <>
        <div className="page-head"><div><h1>IT & CRM</h1></div></div>
        <div className="empty">ამ რეპორტზე წვდომა არ გაქვთ. სუპერ ადმინს შეუძლია „CRM მონაცემების ხარისხის“ ჩართვა.</div>
      </>
    );
  }
  return <ReportSwitch quality apts={aptAllowed} current="quality"><CrmQualityReport tab={t} /></ReportSwitch>;
}

/** IT & CRM-ის რეპორტების გადამრთველი: ჩანს მხოლოდ მაშინ, როცა მომხმარებელს ერთზე მეტი რეპორტი აქვს. */
function ReportSwitch({ quality, apts = true, current, children }: { quality: boolean; apts?: boolean; current: "quality" | "apts"; children: ReactNode }) {
  const items: ["quality" | "apts", string, string][] = [];
  if (quality) items.push(["quality", "CRM მონაცემების ხარისხი", "/itcrm/d1"]);
  if (apts) items.push(["apts", "ბინები: Bitrix24 ↔ საიტი", "/itcrm/apts"]);
  return (
    <>
      {items.length > 1 && (
        <div className="row" style={{ gap: 8, marginBottom: 8 }} role="group" aria-label="რეპორტი">
          {items.map(([k, label, to]) => (
            <button key={k} type="button" className={`btn sm ${current === k ? "primary" : ""}`} aria-pressed={current === k} onClick={() => go(to)}>{label}</button>
          ))}
        </div>
      )}
      {children}
    </>
  );
}

function CrmQualityReport({ tab }: { tab: Tab }) {
  const { profile } = useAuth();
  const [f, setF] = useState<QualityFilters>(EMPTY_QUALITY_FILTERS);
  const [stamp, setStamp] = useState(0);
  const res = useAsync(() => api.crmQuality(f), [f.project, f.manager, f.year, f.month, f.from, f.to, stamp]);
  const p = res.data;
  const stats = useMemo(() => (p ? fieldStats(p) : []), [p]);
  const set = (k: keyof QualityFilters, v: string) => setF((x) => setQualityFilter(x, k, v));
  const any = Object.values(f).some(Boolean);
  const hasData = !!p && p.fields.length > 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>CRM მონაცემების ხარისხი</h1>
          <p className="muted">
            რამდენად სრულად ივსება დილისა და კონტაქტის ველები, რომელი ველი რჩება ან უქმდება, და სად არის დუბლიკატი კონტაქტი. მონაცემი Bitrix24-დან, მხოლოდ წაკითხვით (დილები ყველა ფანელიდან)
            {p?.status?.done_at ? ` · წაკითხულია ${dateKa(p.status.done_at)}` : ""}. ლიდები არ შედის.
          </p>
        </div>
        {canManageUsers(profile) && <RefreshButton onDone={() => setStamp((x) => x + 1)} running={!!p?.status?.running} />}
      </div>

      {p?.status?.error && <Alert kind="err">ბოლო წაკითხვა Bitrix24-დან შეწყდა: {p.status.error}</Alert>}

      <div className="filters" role="group" aria-label="ფილტრები">
        <select className="input" aria-label="პროექტი" value={f.project} onChange={(e) => set("project", e.target.value)} style={{ maxWidth: 200 }}>
          <option value="">ყველა პროექტი</option>
          {QUALITY_PROJECT_OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input" aria-label="პასუხისმგებელი მენეჯერი" value={f.manager} onChange={(e) => set("manager", e.target.value)} style={{ maxWidth: 230 }}>
          <option value="">ყველა მენეჯერი</option>
          {(p?.users ?? []).map((u) => <option key={u.id} value={String(u.id)}>{u.name}{u.active ? "" : " (არააქტიური)"}</option>)}
        </select>
        <select className="input" aria-label="წელი" value={f.year} onChange={(e) => set("year", e.target.value)} style={{ maxWidth: 130 }}>
          <option value="">ყველა წელი</option>
          {[2026, 2025, 2024, 2023, 2022, 2021].map((y) => <option key={y} value={String(y)}>{y}</option>)}
        </select>
        <select className="input" aria-label="თვე" value={f.month} onChange={(e) => set("month", e.target.value)} style={{ maxWidth: 150 }}>
          <option value="">ყველა თვე</option>
          {MONTHS.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
        </select>
        <label className="small muted" title="თარიღის არჩევა წელსა და თვეს ასუფთავებს">დღიდან <input className="input" type="date" aria-label="დღიდან" value={f.from} onChange={(e) => set("from", e.target.value)} /></label>
        <label className="small muted">დღემდე <input className="input" type="date" aria-label="დღემდე" value={f.to} onChange={(e) => set("to", e.target.value)} /></label>
        {any && <button type="button" className="btn ghost sm" onClick={() => setF(EMPTY_QUALITY_FILTERS)}>გასუფთავება ✕</button>}
      </div>

      <Tabs<Tab> value={tab} onChange={(v) => go(`/itcrm/${v}`)} items={TABS} />

      {res.error && !res.loading ? (
        <Alert kind="err">რეპორტის ჩატვირთვა ვერ მოხერხდა: {res.error} <button type="button" className="btn sm" onClick={res.reload}>თავიდან ცდა</button></Alert>
      ) : !p ? (
        <Loading text="რეპორტი იტვირთება…" />
      ) : !hasData ? (
        <div className="empty">
          მონაცემი ჯერ არ არის წაკითხული. Bitrix24-დან წაკითხვა ყოველ ღამე 05:00-ზე იწყება{p.status?.running ? " (ახლა მიმდინარეობს)" : ""}
          {canManageUsers(profile) ? ", ან დააჭირე „Bitrix24-დან განახლებას“." : "."}
        </div>
      ) : (
        <div className="stack" style={{ gap: 16, opacity: res.loading ? 0.6 : 1 }}>
          {tab === "d1" && <D1 p={p} stats={stats} />}
          {tab === "r1" && <R1 stats={stats} exportable={canExport(profile)} />}
          {tab === "secd" && <Sections p={p} stats={stats} entity="D" />}
          {tab === "secc" && <Sections p={p} stats={stats} entity="C" />}
          {tab === "d3" && <D3 p={p} stats={stats} />}
        </div>
      )}
    </>
  );
}

/** Bitrix24-დან ხელახლა წაკითხვა: ნაბიჯ-ნაბიჯ (~25 წმ თითო), სანამ ციკლი დასრულდება. */
function RefreshButton({ onDone, running }: { onDone: () => void; running: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  async function run() {
    setErr(null);
    stop.current = false;
    let force = !running;
    try {
      for (let i = 0; i < 120 && !stop.current; i++) {
        const r = await api.crmQualityStep(force);
        force = false;
        if (r.error) throw new Error(r.error);
        const pr = r.progress ?? {};
        const label = r.stage === "deals" ? `დილები ${fmtInt(pr.deals)}` : r.stage === "contacts" ? `კონტაქტები ${fmtInt(pr.contacts)}` : r.stage === "dups" ? "დუბლიკატები" : r.stage === "busy" ? "სხვა ნაბიჯი მიმდინარეობს" : "ველები";
        setBusy(label);
        if (r.done) break;
        if (r.stage === "busy") await new Promise((ok) => setTimeout(ok, 15000));
      }
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="row" style={{ gap: 8, alignItems: "center" }}>
      {busy && <span className="small muted">იკითხება… {busy}</span>}
      {err && <span className="small" style={{ color: "var(--crit)" }}>{err}</span>}
      <button type="button" className="btn sm" onClick={run} disabled={!!busy} title="Bitrix24-დან ხელახლა წაკითხვა (რამდენიმე წუთი)">Bitrix24-დან განახლება</button>
    </div>
  );
}

function D1({ p, stats }: { p: QualityPayload; stats: FieldStat[] }) {
  const k = qualityKpi(stats);
  const bands = qualityBands(stats);
  return (
    <>
      <p style={{ margin: 0 }}>
        არჩეულ ფილტრში <b>{fmtInt(p.totals.deals)}</b> დილი და <b>{fmtInt(p.totals.contacts)}</b> კონტაქტია. <b>{k.custom}</b> ჩვენი შექმნილი ველიდან{" "}
        <b>{k.cancel}</b> ველი 50%-ზე ნაკლებადაა შევსებული ყველა ფანელში, მათ შორის <b>{k.zero}</b> საერთოდ ცარიელია.
      </p>
      <div className="grid g4">
        <Kpi label="ჩვენი შექმნილი ველები" value={k.custom} foot="დილი და კონტაქტი, UF_ ველები" />
        <Kpi label="უქმდება (<50%)" value={<span style={{ color: "var(--crit)" }}>{k.cancel}</span>} foot={`მათ შორის 0%: ${k.zero}`} />
        <Kpi label="კანდიდატი (50–90%)" value={<span style={{ color: "var(--warn)" }}>{k.candidate}</span>} foot="წყვეტს ველზე პასუხისმგებელი" />
        <Kpi label="რჩება (≥90%)" value={<span style={{ color: "var(--good)" }}>{k.keep}</span>} foot="შესანარჩუნებელი" />
      </div>
      <section className="card">
        <h3>ჩვენი შექმნილი ველები შევსების მიხედვით</h3>
        <div className="sub">თითოეულ ზოლში ველების რაოდენობაა. დილზე შევსება ცალ-ცალკე ითვლება Sales (გაყიდვების) და After Sale ფანელში.</div>
        <div style={{ width: "100%", height: 170 }}>
          <ResponsiveContainer>
            <BarChart data={bands} layout="vertical" margin={{ left: 10, right: 24 }}>
              <CartesianGrid horizontal={false} stroke="#eee6cf" />
              <XAxis type="number" allowDecimals={false} {...axisProps} />
              <YAxis type="category" dataKey="group" width={130} {...axisProps} />
              <Tooltip content={<ChartTip fmt={(v: number) => `${v} ველი`} />} />
              <Bar dataKey="lt50" name="<50% · უქმდება" stackId="a" fill="var(--crit)" />
              <Bar dataKey="mid" name="50–90% · კანდიდატი" stackId="a" fill="var(--warn)" />
              <Bar dataKey="ge90" name="≥90% · რჩება" stackId="a" fill="var(--good)" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="card">
        <h3>როგორ ითვლება</h3>
        <p className="small muted" style={{ margin: 0 }}>
          შევსების % = შევსებული ჩანაწერები ÷ ფილტრში მოხვედრილი ჩანაწერები. დილზე ველის ბედს წყვეტს ის ფანელი, სადაც ველი ყველაზე მეტადაა შევსებული:
          ხელშეკრულების ველები Sales-ში თითქმის ცარიელია, After Sale-ში კი სრულად ივსება, ამიტომ რჩება. რიცხვითი ველი, რომელშიც 0 წერია, ცარიელად ითვლება;
          ჩეკბოქსი შევსებულია მხოლოდ მონიშნული. Bitrix-ის სტანდარტული (სისტემური) ველები ცალკეა მონიშნული. თარიღი = ჩანაწერის შექმნის თარიღი.
          დილის პროექტი აღებულია ველიდან „პროექტი“, სადაც ის ცარიელია — „სასურველი პროექტიდან“; კონტაქტის პროექტი = მისი დილების პროექტები. მენეჯერი = ჩანაწერის პასუხისმგებელი.
        </p>
      </section>
    </>
  );
}

function R1({ stats, exportable }: { stats: FieldStat[]; exportable: boolean }) {
  const [q, setQ] = useState("");
  const [e, setE] = useState("");
  const [d, setD] = useState("");
  const rows = useMemo(() => sortFieldRows(stats.filter((r) => (!e || r.entity === e) && (!d || r.decision === d)
    && (!q || `${r.label} ${r.code}`.toLowerCase().includes(q.trim().toLowerCase())))), [stats, q, e, d]);
  const name = `crm-fields-${new Date().toISOString().slice(0, 10)}`;
  return (
    <section className="card stack">
      <p className="small muted" style={{ margin: 0 }}>
        ყველა ველი შევსების %-ით და წინასწარი გადაწყვეტილებით, ზემოთ არჩეული ფილტრებით. სვეტი „გამოიყენება რეპორტში / რობოტში“ ავტომატურად ვერ დადგინდება, ის IT დეპარტამენტმა უნდა მონიშნოს.
      </p>
      <div className="filters">
        <input className="input grow" type="search" placeholder="ძებნა: სახელი ან კოდი" aria-label="ძებნა" value={q} onChange={(x) => setQ(x.target.value)} />
        <select className="input" aria-label="ობიექტი" value={e} onChange={(x) => setE(x.target.value)} style={{ maxWidth: 170 }}>
          <option value="">ყველა ობიექტი</option><option value="D">დილი</option><option value="C">კონტაქტი</option>
        </select>
        <select className="input" aria-label="გადაწყვეტილება" value={d} onChange={(x) => setD(x.target.value)} style={{ maxWidth: 210 }}>
          <option value="">ყველა გადაწყვეტილება</option>
          <option value="უქმდება">უქმდება (&lt;50%)</option><option value="კანდიდატი">კანდიდატი (50–90%)</option>
          <option value="რჩება">რჩება (≥90%)</option><option value="სისტემური">სისტემური</option>
        </select>
        <span className="small muted">ნაჩვენებია {rows.length} ველი</span>
        {exportable && <>
          <button type="button" className="btn sm" style={{ marginLeft: "auto" }} onClick={() => downloadCsv(`${name}.csv`, fieldRowsForExport(rows))} disabled={!rows.length}>CSV ექსპორტი</button>
          <button type="button" className="btn sm" onClick={() => downloadExcel(`${name}.xls`, fieldRowsForExport(rows), "ველები")} disabled={!rows.length}>Excel</button>
        </>}
      </div>
      <div className="table-wrap" style={{ maxHeight: "70vh" }}>
        <table className="t">
          <thead><tr><th>ობიექტი</th><th>ველი</th><th>ტიპი</th><th style={{ textAlign: "right" }}>Sales %</th><th style={{ textAlign: "right" }}>After Sale %</th><th style={{ textAlign: "right" }}>კონტაქტი %</th><th>გადაწყვეტილება</th><th>შენიშვნა</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.entityLabel}</td>
                <td><div>{r.label}</div><div className="small muted num">{r.code}</div></td>
                <td className="small">{r.type}</td>
                {[r.pctSales, r.pctAfter, r.pctContact].map((v, i) => <td key={i} className="num" style={{ textAlign: "right" }}>{v === null ? "" : fmtPct(v)}</td>)}
                <td><span style={{ fontWeight: 700, color: DECISION_TONE[r.decision] ?? "var(--text-2)" }}>{r.decision}</span></td>
                <td className="small">{r.flag}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty">ველი ვერ მოიძებნა</div>}
      </div>
    </section>
  );
}

function PctRow({ label, sub, v }: { label: string; sub?: string; v: number | null }) {
  const tone = TONE[bandTone(v)];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(120px, 2fr) 3fr 64px", gap: 10, alignItems: "center", padding: "5px 0" }}>
      <div>{label}{sub && <div className="small muted">{sub}</div>}</div>
      <div style={{ background: "var(--bg)", borderRadius: 999, height: 10, overflow: "hidden" }} aria-hidden>
        <div style={{ width: `${v === null ? 0 : Math.max(1, v)}%`, height: "100%", background: tone }} />
      </div>
      <div className="num" style={{ textAlign: "right", fontWeight: 700, color: v === null ? "var(--text-2)" : tone }}>{fmtPct(v)}</div>
    </div>
  );
}

function Sections({ p, stats, entity }: { p: QualityPayload; stats: FieldStat[]; entity: "D" | "C" }) {
  const [lay, setLay] = useState<"D0" | "D3">("D0");
  const layout = entity === "C" ? "C" : lay;
  const fields = useMemo(() => sectionFields(p, stats), [p, stats]);
  const secs: SectionStat[] = useMemo(() => sectionStats(fields).filter((s) => s.layout === layout), [fields, layout]);
  const byField = (s: SectionStat): SectionField[] => fields.filter((r) => r.layout === layout && r.section === s.section)
    .sort((a, b) => (s.so === 99 ? (a.pct ?? -1) - (b.pct ?? -1) : a.fo - b.fo));
  const noun = entity === "C" ? "კონტაქტის" : "დილის";
  return (
    <>
      <p className="small muted" style={{ margin: 0 }}>
        {noun} ბარათის სექციები ისე, როგორც Bitrix24-ში ჩანს. სექციის % = მასში შემავალი ველების საშუალო შევსება, ზემოთ არჩეული ფილტრებით.
        {entity === "D" ? " Sales და After Sale ფანელებს ბარათის სხვადასხვა განლაგება აქვთ." : ""}
      </p>
      {entity === "D" && (
        <div className="row" style={{ gap: 8 }} role="group" aria-label="ფანელი">
          {(["D0", "D3"] as const).map((k) => (
            <button key={k} type="button" className={`btn sm ${lay === k ? "primary" : ""}`} aria-pressed={lay === k} onClick={() => setLay(k)}>
              {k === "D0" ? "Sales ფანელის ბარათი" : "After Sale ფანელის ბარათი"}
            </button>
          ))}
        </div>
      )}
      {!secs.length ? (
        <div className="empty">ბარათის განლაგება Bitrix24-დან ვერ წავიკითხეთ{p.status?.notes?.length ? `: ${p.status.notes.join("; ")}` : ""}.</div>
      ) : (
        <>
          <section className="card">
            <h3>სექციების შევსება</h3>
            {secs.map((s) => <PctRow key={s.section} label={s.section} sub={`${s.fields} ველი · ${s.low} მათგანი 50%-ზე დაბლა`} v={s.avg} />)}
            <p className="small muted" style={{ margin: "8px 0 0" }}>„კარტაზე არ ჩანს“ — ჩვენი შექმნილი ველები, რომლებიც ამ ბარათზე საერთოდ არ არის გამოტანილი. ისინი გაუქმების პირველი კანდიდატებია.</p>
          </section>
          <div className="grid g2">
            {secs.map((s) => {
              const rows = byField(s);
              const list = rows.map((r) => <PctRow key={r.code} label={r.label} sub={r.counted ? r.code : `${r.code} · არ დათვლილა`} v={r.pct} />);
              return (
                <section className="card" key={s.section}>
                  <h3 style={{ display: "flex", justifyContent: "space-between" }}><span>{s.section}</span><span style={{ color: TONE[bandTone(s.avg)] }}>{fmtPct(s.avg)}</span></h3>
                  {s.so === 99 ? <details><summary>ველების ჩვენება ({rows.length})</summary>{list}</details> : list}
                </section>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function BarList({ items, color }: { items: { label: string; v: number }[]; color: string }) {
  const max = Math.max(1, ...items.map((i) => i.v));
  return (
    <div>
      {items.map((i) => (
        <div key={i.label} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 2fr) 3fr 64px", gap: 10, alignItems: "center", padding: "5px 0" }}>
          <div>{i.label}</div>
          <div style={{ background: "var(--bg)", borderRadius: 999, height: 10, overflow: "hidden" }} aria-hidden><div style={{ width: `${(100 * i.v) / max}%`, height: "100%", background: color }} /></div>
          <div className="num" style={{ textAlign: "right" }}>{fmtInt(i.v)}</div>
        </div>
      ))}
    </div>
  );
}

function D3({ p, stats }: { p: QualityPayload; stats: FieldStat[] }) {
  const d = p.dup;
  const { extra, extraPct } = dupShare(d);
  const pnContact = stats.find((r) => r.key === "C:UF_CRM_1657710938851")?.filledContact ?? null;
  const pnDeal = stats.find((r) => r.key === "D:UF_CRM_1666180037458")?.filledAll ?? null;
  return (
    <>
      <p style={{ margin: 0 }}>
        არჩეულ ფილტრში <b>{fmtInt(d.contacts)}</b> კონტაქტიდან <b>{fmtInt(d.dup_records)}</b> სხვა კონტაქტის დუბლიკატია (<b>{fmtInt(d.dup_groups)}</b> ჯგუფი).
        გაერთიანების შემდეგ <b>{fmtInt(extra)}</b> ზედმეტი ჩანაწერი გაქრება, ანუ <b>{fmtPct(extraPct)}</b>.
      </p>
      <div className="grid g4">
        <Kpi label="დუბლიკატების ჯგუფები" value={fmtInt(d.dup_groups)} foot={`ჩანაწერები ჯგუფებში: ${fmtInt(d.dup_records)}`} />
        <Kpi label="ზედმეტი ჩანაწერი" value={<span style={{ color: "var(--crit)" }}>{fmtInt(extra)}</span>} foot={`${fmtPct(extraPct)} კონტაქტებისა (მიზანი <1%)`} />
        <Kpi label="After Sale კლიენტი დუბლიკატში" value={<span style={{ color: "var(--warn)" }}>{fmtInt(d.asc_dup)}</span>} foot={`${fmtInt(d.asc)} After Sale კონტაქტიდან`} />
        <Kpi label="შესამოწმებელი" value={fmtInt(d.suspects)} foot="ტელეფონი ემთხვევა, სახელი არა" />
      </div>
      <div className="grid g2">
        <section className="card">
          <h3>რის მიხედვით დაემთხვა</h3>
          <BarList color="var(--crit)" items={[{ label: "ტელეფონი + სახელი", v: d.by_phone ?? 0 }, { label: "ელფოსტა + სახელი", v: d.by_email ?? 0 }, { label: "პირადი ნომერი", v: d.by_pn ?? 0 }]} />
          <p className="small muted" style={{ margin: "8px 0 0" }}>ჯგუფების რაოდენობა. ერთი ჯგუფი შეიძლება რამდენიმე ნიშნით დაემთხვეს.</p>
        </section>
        <section className="card">
          <h3>ჯგუფის ზომა ფილტრში</h3>
          <BarList color="var(--bl-black)" items={[1, 2, 3, 4].map((k) => ({ label: `${k} ჩანაწერი`, v: d[`size${k}`] ?? 0 })).concat([{ label: "5 და მეტი", v: d.size5 ?? 0 }])} />
          <p className="small muted" style={{ margin: "8px 0 0" }}>რამდენი ჩანაწერია ერთ ჯგუფში არჩეული ფილტრის შიგნით. „1“ ნიშნავს, რომ ჯგუფის დანარჩენი წევრები ფილტრის გარეთაა.</p>
        </section>
      </div>
      <section className="card">
        <h3>ახალი დუბლიკატები თვეების მიხედვით</h3>
        <div className="sub">თვეში შექმნილი კონტაქტები, რომლებიც უკვე არსებული კონტაქტის დუბლიკატია. მიმდინარე თვე ჯერ არ დასრულებულა.</div>
        {!p.trend.length ? <div className="empty">არჩეულ ფილტრში კონტაქტი არ არის.</div> : (
          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={p.trend} margin={{ left: 0, right: 10 }}>
                <CartesianGrid vertical={false} stroke="#eee6cf" />
                <XAxis dataKey="month" {...axisProps} minTickGap={20} />
                <YAxis allowDecimals={false} {...axisProps} width={40} />
                <Tooltip content={<ChartTip fmt={(v: number) => fmtInt(v)} />} />
                <Bar dataKey="dups" name="ახალი დუბლიკატი" fill="var(--crit)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
      <section className="card">
        <h3>რა გამოჩნდა</h3>
        <p style={{ margin: "0 0 8px" }}>
          პირადი ნომერი არჩეულ ფილტრში კონტაქტზე <b>{fmtInt(pnContact)}</b> ჩანაწერს აქვს, დილზე კი <b>{fmtInt(pnDeal)}</b> ჩანაწერს. პირადი ნომერი ძირითადად დილზე იწერება და არა კონტაქტზე,
          ამიტომ დუბლიკატები ძირითადად ტელეფონითა და სახელით მოიძებნა.
        </p>
        <p className="small muted" style={{ margin: 0 }}>
          წესი: დუბლიკატია ერთნაირი პირადი ნომერი, ან ერთნაირი ტელეფონი / ელფოსტა და ერთნაირი სახელი (ქართულად ან ლათინურად; სიტყვების რიგი არ მოქმედებს). ტელეფონი შედარებამდე ერთ ფორმატზე
          დაიყვანება. ჯგუფები მთელ ბაზაზეა დათვლილი, ფილტრი მხოლოდ აჩვენებს, რომელი მათგანი ხვდება არჩეულში. „შესამოწმებელი“ ჩანაწერები დუბლიკატად არ ითვლება.
          სახელები და ტელეფონები რეპორტში არ ინახება: შედარება დაშიფრული ანაბეჭდებით ხდება.
        </p>
      </section>
    </>
  );
}
