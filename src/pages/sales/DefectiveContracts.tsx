import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { Kpi } from "../../components/ui";
import { canViewPii, displayPersonName } from "../../lib/domain";
import {
  AGING_RED_MINUTES,
  DefectiveRow,
  agingTone,
  buildDefectiveContracts,
  dayLabel,
  defectiveDaily,
  defectiveKpis,
  floorAptText,
  fmtBusinessAging,
  fmtEntryShort,
  sourceKey,
  sourceLabel,
} from "../../lib/defectiveContracts";
import { fmtDateTime, fmtMoney, fmtNum } from "../../lib/format";
import { axisProps, SERIES, useSales } from "./common";

const TONE_CLASS: Record<string, string> = { neutral: "", warn: "warn", bad: "bad", unknown: "off" };

export function DefectiveContracts() {
  const { all, data, cal, openDeal, from, to } = useSales();
  const { profile } = useAuth();
  const pii = canViewPii(profile);
  const [project, setProject] = useState("");
  const [manager, setManager] = useState("");
  const [sourceKeys, setSourceKeys] = useState<string[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const now = useMemo(() => Date.now(), [all, data.history, cal]);
  const portal = (data.settings.bitrix_portal_url || "https://crm.biograpi.ge").replace(/\/$/, "");

  const universe = useMemo(() => buildDefectiveContracts({
    deals: all,
    history: data.history,
    cal,
    now,
    period: { from, to },
    aliases: data.settings.project_aliases,
  }), [all, data.history, cal, now, from, to, data.settings.project_aliases]);

  const rows = useMemo(() => buildDefectiveContracts({
    deals: all,
    history: data.history,
    cal,
    now,
    filters: { project, manager, sourceKeys },
    period: { from, to },
    aliases: data.settings.project_aliases,
  }), [all, data.history, cal, now, project, manager, sourceKeys, from, to, data.settings.project_aliases]);

  const projects = useMemo(() => unique(universe.map((row) => row.project)), [universe]);
  const managers = useMemo(() => unique(universe.map((row) => row.manager)), [universe]);
  const sources = useMemo(() => {
    const map = new Map<string, string>();
    for (const deal of all) {
      if (deal.category_id !== 0 || deal.stage_id !== "UC_JZUOYF") continue;
      map.set(sourceKey(deal), sourceLabel(deal));
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "ka"));
  }, [all]);

  const kpis = useMemo(() => defectiveKpis(rows, now), [rows, now]);
  const days = useMemo(() => defectiveDaily(rows), [rows]);
  const selected = day && days.some((item) => item.day === day) ? day : null;
  const listed = selected ? rows.filter((row) => row.day === selected) : rows;
  const fresh = data.syncedAt ? fmtDateTime(data.syncedAt) : null;
  const anyFilter = project || manager || sourceKeys.length > 0;

  function toggleSource(key: string) {
    setSourceKeys((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
    setDay(null);
  }

  function onBar(entry: { day?: string; payload?: { day?: string } }) {
    const next = entry?.day ?? entry?.payload?.day;
    if (!next) return;
    setDay((current) => current === next ? null : next);
  }

  return (
    <section className="defect-block stack" style={{ gap: 16 }} aria-label="დახარვეზებული ხელშეკრულებები">
      <div className="card">
        <div className="row">
          <h3 style={{ margin: 0 }}>დახარვეზებული ხელშეკრულებები (მიმდინარე მდგომარეობა)</h3>
          <span className="pill" aria-label="მიმდინარე რაოდენობა">{fmtNum(kpis.count)}</span>
        </div>
        <p className="sub" style={{ margin: "8px 0 0" }}>
          მიმდინარე მდგომარეობა · დრო ითვლება სამუშაო საათებით (ორშ–პარ, 10:00–18:00, თბილისი) · გასწორება = ნებისმიერ შემდეგ სტატუსზე გადასვლა
        </p>
        {fresh && <p className="small muted" style={{ margin: "6px 0 0" }}>მონაცემები {fresh} დროისთვის</p>}
      </div>

      {!universe.length ? (
        <div className="card defect-empty">ამჟამად დახარვეზებული ხელშეკრულებები არ არის</div>
      ) : (
        <>
          <div className="filters" role="search">
            <select className="input" aria-label="პროექტი" value={project} onChange={(e) => { setProject(e.target.value); setDay(null); }}>
              <option value="">პროექტი: ყველა</option>
              {projects.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <select className="input" aria-label="მენეჯერი" value={manager} onChange={(e) => { setManager(e.target.value); setDay(null); }}>
              <option value="">მენეჯერი: ყველა</option>
              {managers.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <details className="source-pick">
              <summary className="input">წყარო: {sourceKeys.length ? `${sourceKeys.length} არჩეული` : "ყველა"}</summary>
              <div className="source-menu" role="group" aria-label="წყარო">
                {sources.map(([key, label]) => (
                  <label key={key} className="check">
                    <input type="checkbox" checked={sourceKeys.includes(key)} onChange={() => toggleSource(key)} />
                    {label}
                  </label>
                ))}
                {!sources.length && <span className="small muted">წყარო არ არის</span>}
              </div>
            </details>
            {anyFilter && (
              <button className="btn ghost sm" type="button" onClick={() => { setProject(""); setManager(""); setSourceKeys([]); setDay(null); }}>გასუფთავება ✕</button>
            )}
          </div>

          <div className="grid defect-kpis">
            <Kpi label="დახარვეზებული" value={fmtNum(kpis.count)} foot={fmtMoney(kpis.usd)} />
            <Kpi tone={kpis.addedToday > 0 ? "accent" : undefined} label="დღეს დამატებული" value={fmtNum(kpis.addedToday)} foot="თბილისის დღე" />
            <Kpi label="საშუალო დაყოვნება" value={<AgingFigure minutes={kpis.avg} />} foot={`მედიანა · ${keepUnit(fmtBusinessAging(kpis.median))}`} />
            <Kpi tone={kpis.max != null && kpis.max > AGING_RED_MINUTES ? "accent" : undefined} label="მაქს. დაყოვნება" value={<AgingFigure minutes={kpis.max} />} foot="სამუშაო საათი" />
          </div>

          <div className="card">
            <div className="row">
              <h3 style={{ margin: 0 }}>დღეების მიხედვით</h3>
              {selected && (
                <button className="pill defect-day-chip" type="button" onClick={() => setDay(null)}>
                  {dayLabel(selected)} · გასუფთავება ✕
                </button>
              )}
            </div>
            <p className="sub">შესვლის კალენდარული დღე, თბილისის დრო. სვეტზე დაჭერა სიას იმ დღით ფილტრავს.</p>
            <div className="defect-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={days} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#eee7cf" vertical={false} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={12} />
                  <YAxis {...axisProps} allowDecimals={false} width={32} />
                  <Tooltip content={<DefectTip />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
                  <Bar dataKey="count" name="რაოდენობა" radius={[4, 4, 0, 0]} minPointSize={3} onClick={(entry: any) => onBar(entry)}>
                    {days.map((item) => (
                      <Cell key={item.day} fill={item.day === selected ? SERIES.primary : SERIES.accent} cursor="pointer" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card defect-desktop">
            <div className="table-wrap">
              <table className="t defect-table">
                <thead>
                  <tr>
                    <th>დაყოვნება</th>
                    <th>Deal ID</th>
                    <th>პროექტი</th>
                    <th>სართული / ბინა</th>
                    <th className="r">ღირებულება</th>
                    <th>მენეჯერი</th>
                    <th>წყარო</th>
                    <th>შესვლის თარიღი</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((row) => (
                    <tr key={row.id} className="click" onClick={() => openDeal(row.id)}>
                      <td><AgingBadge row={row} /></td>
                      <td>
                        <DealLink id={row.id} portal={portal} />
                        {pii && <div className="small muted">{displayPersonName(profile, row.clientName)}</div>}
                      </td>
                      <td>{row.project}</td>
                      <td>{floorAptText(row.floor, row.apartment)}</td>
                      <td className="num r">{fmtMoney(row.usd, row.currency)}</td>
                      <td>{row.manager}</td>
                      <td>{row.sourceLabel}</td>
                      <td className="num">{row.enteredAt ? fmtEntryShort(row.enteredAt) : "თარიღი უცნობია"}</td>
                    </tr>
                  ))}
                  {!listed.length && <tr><td colSpan={8} className="empty">ამ დღეს დახარვეზებული ხელშეკრულება არ ჩანს</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="defect-mobile">
            {listed.map((row) => (
              <article key={row.id} className="defect-card" onClick={() => openDeal(row.id)}>
                <div className="defect-card-top">
                  <AgingBadge row={row} />
                  <DealLink id={row.id} portal={portal} />
                </div>
                <div className="defect-card-mid">
                  <span>{row.project} · სართ. {row.floor ?? "—"}, ბინა {row.apartment ?? "—"}</span>
                  <b>{fmtMoney(row.usd, row.currency)}</b>
                </div>
                <div className="defect-card-bot">
                  {row.manager} · დახარვეზდა: {row.enteredAt ? fmtEntryShort(row.enteredAt) : "თარიღი უცნობია"}
                </div>
                {pii && <div className="small muted">{displayPersonName(profile, row.clientName)}</div>}
              </article>
            ))}
            {!listed.length && <div className="card empty">ამ დღეს დახარვეზებული ხელშეკრულება არ ჩანს</div>}
          </div>
        </>
      )}
    </section>
  );
}

function keepUnit(text: string): string {
  return text.replace(/(\d+)\s+(სთ|წთ)/g, "$1\u00A0$2");
}

function AgingFigure({ minutes }: { minutes: number | null }) {
  const text = fmtBusinessAging(minutes);
  const parts = text.match(/^(.*სამ\. დღე)\s+(\d+\sსთ)$/);
  if (!parts) return <>{text}</>;
  return <span className="aging-figure">{parts[1]}<br />{parts[2]}</span>;
}

function AgingBadge({ row }: { row: DefectiveRow }) {
  const tone = agingTone(row.businessMinutes);
  const text = tone === "unknown" ? "თარიღი უცნობია" : fmtBusinessAging(row.businessMinutes);
  return <span className={`pill ${TONE_CLASS[tone]}`}>{text}</span>;
}

function DealLink({ id, portal }: { id: number; portal: string }) {
  return (
    <a className="defect-id" href={`${portal}/crm/deal/details/${id}/`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      {id} ↗
    </a>
  );
}

function DefectTip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  if (!row) return null;
  return (
    <div className="tt">
      <b>{row.label}</b>
      <div>რაოდენობა: {fmtNum(row.count)}</div>
      <div>ჯამი: {fmtMoney(row.usd)}</div>
    </div>
  );
}

function unique(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, "ka"));
}
