import { Fragment, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { Kpi, Loading, SortTh, sortRows, type SortState } from "../../components/ui";
import { bitrixDealUrl } from "../../lib/contactDeals";
import { canExport } from "../../lib/domain";
import { api } from "../../lib/api";
import { fmtDay, fmtMoney, fmtNum, fmtPct, downloadCsv } from "../../lib/format";
import {
  DEFAULT_C360_FILTERS, NOT_SET, SALE_STAGE_IDS, SLICES, STAGE_FALLBACK,
  filterDeals, groupClients, parseClient360, sliceBy, summarize, uniqueValues,
  type C360Client, type C360Deal, type C360Filters, type SliceKey,
} from "../../lib/client360";
import { ChartTip, SERIES, axisProps } from "../sales/common";

const PORTAL = "https://crm.biograpi.ge";
const PAGE = 50;
const usd = (x: number) => fmtMoney(x) === "—" ? "0 $" : fmtMoney(x);

function stagePill(stageId: string): string {
  if (stageId === "WON") return "ok";
  if (stageId === "UC_JZUOYF") return "bad";
  return "warn";
}

export function Client360Report() {
  const { profile } = useAuth();
  const [state, setState] = useState<{ loading: boolean; deals?: C360Deal[]; pii?: boolean; synced?: string | null; paySynced?: string | null; error?: string }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  const [f, setF] = useState<C360Filters>(DEFAULT_C360_FILTERS);
  const [slice, setSlice] = useState<SliceKey>("channelGroup");
  const [metric, setMetric] = useState<"value" | "deals" | "clients">("value");
  const [sort, setSort] = useState<SortState>({ key: "value", dir: -1 });
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    api.marketingClient360()
      .then((p) => { if (alive) setState({ loading: false, deals: parseClient360(p), pii: p.pii, synced: p.synced_at, paySynced: p.payments_synced_at }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : String(e) }); });
    return () => { alive = false; };
  }, [attempt]);

  const all = state.deals ?? [];
  const deals = useMemo(() => filterDeals(all, f), [all, f]);
  const sum = useMemo(() => summarize(deals), [deals]);
  const clients = useMemo(() => groupClients(deals), [deals]);
  const sliceRows = useMemo(() => sliceBy(deals, slice), [deals, slice]);
  const sortedClients = useMemo(() => sortRows(clients, sort, (c: C360Client, k) => {
    switch (k) {
      case "name": return c.name ?? `#${c.contactId ?? ""}`;
      case "deals": return c.deals.length;
      case "value": return c.value;
      case "paid": return c.paid;
      case "paidShare": return c.value ? c.paid / c.value : 0;
      case "last": return c.lastContract ?? "";
      default: return "";
    }
  }), [clients, sort]);
  useEffect(() => { setLimit(PAGE); setOpen(null); }, [f, sort]);

  const projects = useMemo(() => uniqueValues(all, (d) => d.project), [all]);
  const people = useMemo(() => uniqueValues(all, (d) => d.responsible), [all]);
  const groups = useMemo(() => uniqueValues(all, (d) => d.channelGroup), [all]);
  const pii = !!state.pii;
  const slices = SLICES.filter((s) => pii || !("pii" in s && s.pii));
  const sliceLabel = SLICES.find((s) => s.key === slice)?.label ?? "";
  const anyFilter = JSON.stringify(f) !== JSON.stringify(DEFAULT_C360_FILTERS);
  const set = (patch: Partial<C360Filters>) => setF((x) => ({ ...x, ...patch }));
  const exportOn = canExport(profile);
  const chartRows = sliceRows.slice(0, 14).map((r) => ({ ...r, name: r.label.length > 22 ? `${r.label.slice(0, 21)}…` : r.label }));

  const clientLabel = (c: { name: string | null; contactId: number | null }) => c.name ?? (c.contactId ? `კლიენტი #${c.contactId}` : "კონტაქტი არ არის");

  const csv = () => downloadCsv(`client-360-${new Date().toISOString().slice(0, 10)}.csv`, [
    ["კონტაქტი ID", "კლიენტი", ...(pii ? ["ტელეფონი", "ელ-ფოსტა"] : []), "დილი", "ეტაპი", "პროექტი", "ობიექტი", "ბინა", "ტიპი", "ფართი", "ფასი 1 მ²", "ღირებულება $",
      "გადახდილი $", "ბოლო გადახდა", "შექმნა", "ხელშეკრულება", "ხელშეკრულებამდე (დღე)", "პასუხისმგებელი", "არხების ჯგუფი", "არხი", "წყარო", "რა არხით გაიგო", "კამპანია", "UTM წყარო",
      ...(pii ? ["მოქალაქეობა", "ქვეყანა", "სქესი", "დასაქმება"] : [])],
    ...deals.map((d) => [d.contactId ?? "", pii ? d.name ?? "" : "", ...(pii ? [d.phone ?? "", d.email ?? ""] : []), d.dealId, d.stage, d.project, d.building ?? "", d.apartment ?? "", d.aptType, d.area ?? "", d.priceSqm ?? "", d.price,
      d.paid, d.lastPay ?? "", d.created ?? "", d.contract ?? "", d.leadDays ?? "", d.responsible, d.channelGroup, d.channel, d.source, d.infoChannel, d.campaign, d.utmSource,
      ...(pii ? [d.citizenship, d.country, d.gender, d.employment] : [])]),
  ]);

  return (
    <>
      {(exportOn && deals.length > 0) || state.paySynced ? (
        <div className="row" style={{ justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <span className="small muted">{state.paySynced ? `ჩარიცხვები ${fmtDay(state.paySynced.slice(0, 10))}-ის მდგომარეობით` : ""}</span>
          {exportOn && deals.length > 0 && <button className="btn sm" onClick={csv}>CSV</button>}
        </div>
      ) : null}

      {state.loading && <Loading />}
      {state.error && (
        <div className="empty">მონაცემი ვერ ჩაიტვირთა: {state.error} <button className="btn sm" onClick={() => setAttempt((x) => x + 1)}>თავიდან ცდა</button></div>
      )}

      {!state.loading && !state.error && (
        <div className="stack">
          <div className="filters" role="search">
            <label className="field small">ხელშეკრულება — დან <input className="input" type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
            <label className="field small">მდე <input className="input" type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
            <select className="input" aria-label="პროექტი" value={f.project} onChange={(e) => set({ project: e.target.value })}>
              <option value="">პროექტი: ყველა</option>
              {projects.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <select className="input" aria-label="ეტაპი" value={f.stage} onChange={(e) => set({ stage: e.target.value })}>
              <option value="">ეტაპი: 4-ივე</option>
              {SALE_STAGE_IDS.map((x) => <option key={x} value={x}>{STAGE_FALLBACK[x]}</option>)}
            </select>
            <select className="input" aria-label="არხების ჯგუფი" value={f.channelGroup} onChange={(e) => set({ channelGroup: e.target.value })}>
              <option value="">არხი: ყველა</option>
              {groups.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <select className="input" aria-label="პასუხისმგებელი" value={f.responsible} onChange={(e) => set({ responsible: e.target.value })}>
              <option value="">პასუხისმგებელი: ყველა</option>
              {people.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <input className="input grow" type="search" placeholder={pii ? "ძებნა: სახელი, ტელეფონი, დილი, ბინა" : "ძებნა: დილი, კონტაქტის ID, ბინა"} value={f.search} onChange={(e) => set({ search: e.target.value })} />
            {!f.from && !f.to && (
              <label className="small" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={f.withoutContract} onChange={(e) => set({ withoutContract: e.target.checked })} /> ხელშეკრულების თარიღის გარეშეც
              </label>
            )}
            {anyFilter && <button className="btn ghost sm" type="button" onClick={() => setF(DEFAULT_C360_FILTERS)}>გასუფთავება ✕</button>}
          </div>

          {!deals.length && <div className="empty">ამ ფილტრებით გარიგება არ არის.</div>}

          {deals.length > 0 && (
            <>
              <div className="grid g4">
                <Kpi tone="accent" label="კლიენტი" value={fmtNum(sum.clients)} foot={`${fmtNum(sum.deals)} გარიგება`} />
                <Kpi label="ღირებულება" value={<span style={{ whiteSpace: "nowrap", fontSize: "0.82em" }}>{usd(sum.value)}</span>} foot={`საშუალო გარიგება ${usd(sum.avgDeal)}`} />
                <Kpi label="გადახდილი" value={fmtPct(sum.value ? sum.paid / sum.value : null)} foot={`${usd(sum.paid)} · ჩარიცხვები 2025-დან`} />
                <Kpi label="განმეორებითი კლიენტი" value={fmtNum(sum.repeatClients)} foot={`${fmtPct(sum.clients ? sum.repeatClients / sum.clients : null)} · ${fmtNum(sum.repeatDeals)} გარიგება`} />
              </div>
              <div className="grid g4">
                <Kpi label="საშუალო კლიენტზე" value={<span style={{ whiteSpace: "nowrap", fontSize: "0.82em" }}>{usd(sum.avgClient)}</span>} foot="ღირებულება / კლიენტი" />
                <Kpi label="ხელშეკრულებამდე (საშუალო)" value={sum.avgLeadDays == null ? "—" : `${fmtNum(sum.avgLeadDays)} დღე`} foot={sum.medianLeadDays == null ? "" : `მედიანა ${fmtNum(sum.medianLeadDays)} დღე · შექმნიდან`} />
                <Kpi label="დასრულებული" value={fmtNum(deals.filter((d) => d.stageId === "WON").length)} foot={`დანარჩენი 3 ეტაპი: ${fmtNum(deals.filter((d) => d.stageId !== "WON").length)}`} />
                <Kpi label="ხელშეკრულების თარიღის გარეშე" value={fmtNum(sum.withoutContract)} foot={sum.withoutContract ? "გაყიდვად არ ითვლება — ჩანს მიმდინარე ეტაპზე" : "ყველას აქვს თარიღი"} />
              </div>

              <div className="card">
                <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <h3 style={{ margin: 0 }}>ჭრილი: {sliceLabel}</h3>
                  <div className="seg" role="group" aria-label="მაჩვენებელი">
                    <button type="button" className={metric === "value" ? "on" : ""} onClick={() => setMetric("value")}>ღირებულება</button>
                    <button type="button" className={metric === "deals" ? "on" : ""} onClick={() => setMetric("deals")}>გარიგება</button>
                    <button type="button" className={metric === "clients" ? "on" : ""} onClick={() => setMetric("clients")}>კლიენტი</button>
                  </div>
                </div>
                <div className="row" style={{ flexWrap: "wrap", gap: 6, margin: "12px 0" }}>
                  {slices.map((s) => (
                    <button key={s.key} type="button" className={`pill${slice === s.key ? " g-contracted" : ""}`} style={{ cursor: "pointer", border: 0 }} onClick={() => setSlice(s.key)}>{s.label}</button>
                  ))}
                </div>
                <div style={{ height: Math.max(220, chartRows.length * 30) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid stroke="#eee7cf" horizontal={false} />
                      <XAxis type="number" {...axisProps} tickFormatter={(v: number) => metric === "value" ? `${Math.round(v / 1000)}k` : String(v)} />
                      <YAxis type="category" dataKey="name" {...axisProps} width={170} />
                      <Tooltip content={<ChartTip fmt={(v: number) => metric === "value" ? usd(v) : fmtNum(v)} />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
                      <Bar dataKey={metric} name={metric === "value" ? "ღირებულება" : metric === "deals" ? "გარიგება" : "კლიენტი"} fill={SERIES.accent} radius={[0, 4, 4, 0]} minPointSize={2} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="table-wrap">
                  <table className="t">
                    <thead>
                      <tr>
                        <th>{sliceLabel}</th><th className="r">კლიენტი</th><th className="r">გარიგება</th><th className="r">ღირებულება $</th>
                        <th className="r">წილი</th><th className="r">საშუალო $</th><th className="r">გადახდილი $</th><th className="r">გადახდილი %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sliceRows.map((r) => (
                        <tr key={r.label}>
                          <td>{r.label === NOT_SET ? <span className="muted">{r.label}</span> : r.label}</td>
                          <td className="r num">{fmtNum(r.clients)}</td>
                          <td className="r num">{fmtNum(r.deals)}</td>
                          <td className="r num" style={{ fontWeight: 700 }}>{fmtNum(r.value)}</td>
                          <td className="r num">{fmtPct(r.share)}</td>
                          <td className="r num">{fmtNum(r.avgDeal)}</td>
                          <td className="r num">{fmtNum(r.paid)}</td>
                          <td className="r num">{fmtPct(r.paidShare)}</td>
                        </tr>
                      ))}
                      <tr style={{ fontWeight: 700 }}>
                        <td>სულ</td><td className="r num">{fmtNum(sum.clients)}</td><td className="r num">{fmtNum(sum.deals)}</td><td className="r num">{fmtNum(sum.value)}</td>
                        <td className="r num">100%</td><td className="r num">{fmtNum(sum.avgDeal)}</td><td className="r num">{fmtNum(sum.paid)}</td><td className="r num">{fmtPct(sum.value ? sum.paid / sum.value : null)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {slice === "clientType" || slice === "month" ? null : <p className="small muted">კლიენტი ერთზე მეტ სტრიქონში შეიძლება იყოს (მაგ. ორი გარიგება ორ პროექტში), ამიტომ სვეტის ჯამი კლიენტების საერთო რაოდენობას შეიძლება აჭარბებდეს.</p>}
              </div>

              <h2>კლიენტები</h2>
              <div className="card table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <SortTh k="name" label="კლიენტი" sort={sort} setSort={setSort} />
                      {pii && <th>ტელეფონი</th>}
                      <SortTh k="deals" label="გარიგება" sort={sort} setSort={setSort} right />
                      <th>პროექტი</th>
                      <SortTh k="value" label="ღირებულება $" sort={sort} setSort={setSort} right />
                      <SortTh k="paid" label="გადახდილი $" sort={sort} setSort={setSort} right />
                      <SortTh k="paidShare" label="%" sort={sort} setSort={setSort} right />
                      <th>პირველი წყარო</th><th>პასუხისმგებელი</th>
                      <SortTh k="last" label="ბოლო ხელშეკრულება" sort={sort} setSort={setSort} />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedClients.slice(0, limit).map((c) => (
                      <Fragment key={c.key}>
                        <tr style={{ cursor: "pointer" }} onClick={() => setOpen(open === c.key ? null : c.key)}>
                          <td><span aria-hidden="true">{open === c.key ? "▾" : "▸"}</span> <b>{clientLabel(c)}</b>{pii && c.citizenship !== NOT_SET ? <span className="small muted"> · {c.citizenship}</span> : null}</td>
                          {pii && <td className="num">{c.phone ?? "—"}</td>}
                          <td className="r num">{c.deals.length > 1 ? <span className="pill g-contracted">{c.deals.length}</span> : 1}</td>
                          <td>{c.projects.join(", ")}</td>
                          <td className="r num" style={{ fontWeight: 700 }}>{fmtNum(c.value)}</td>
                          <td className="r num">{fmtNum(c.paid)}</td>
                          <td className="r num">{fmtPct(c.value ? c.paid / c.value : null, 0)}</td>
                          <td>{c.firstSource}<div className="small muted">{c.firstChannel}</div></td>
                          <td>{c.responsible.join(", ")}</td>
                          <td className="num">{fmtDay(c.lastContract)}</td>
                        </tr>
                        {open === c.key && (
                          <tr>
                            <td colSpan={pii ? 10 : 9} style={{ background: "var(--bl-warm-200, #f6f2e2)" }}>
                              {pii && (c.email || c.phone) && <div className="small" style={{ marginBottom: 6 }}>{[c.phone, c.email].filter(Boolean).join(" · ")}</div>}
                              <table className="t">
                                <thead>
                                  <tr>
                                    <th>დილი</th><th>ეტაპი</th><th>ობიექტი / ბინა</th><th>ტიპი</th><th className="r">ფართი</th><th className="r">ღირებულება $</th><th className="r">გადახდილი $</th>
                                    <th>შექმნა → ხელშეკრულება</th><th>წყარო / არხი</th><th>რა არხით გაიგო</th><th>კამპანია</th>
                                    {pii && <th>დემოგრაფია</th>}
                                  </tr>
                                </thead>
                                <tbody>
                                  {c.deals.map((d) => (
                                    <tr key={d.dealId}>
                                      <td className="num"><a href={bitrixDealUrl(PORTAL, d.dealId)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ fontWeight: 700 }}>#{d.dealId}</a></td>
                                      <td><span className={`pill ${stagePill(d.stageId)}`}>{d.stage}</span></td>
                                      <td>{[d.project, d.building, d.block && `ბლ. ${d.block}`, d.floor && `სართ. ${d.floor}`, d.apartment && `№${d.apartment}`].filter(Boolean).join(" · ")}</td>
                                      <td>{d.aptType}</td>
                                      <td className="r num">{d.area ? `${fmtNum(d.area, 1)} მ²` : "—"}</td>
                                      <td className="r num">{fmtNum(d.price)}</td>
                                      <td className="r num">{fmtNum(d.paid)}{d.lastPay ? <div className="small muted">{fmtDay(d.lastPay)}</div> : null}</td>
                                      <td className="num">{fmtDay(d.created)} → {fmtDay(d.contract)}{d.leadDays != null ? <div className="small muted">{fmtNum(d.leadDays)} დღე</div> : null}</td>
                                      <td>{d.source}<div className="small muted">{d.channelGroup} · {d.channel}</div></td>
                                      <td>{d.infoChannel}</td>
                                      <td>{d.campaign}{d.utmSource !== NOT_SET ? <div className="small muted">UTM: {d.utmSource}</div> : null}</td>
                                      {pii && <td className="small">{[d.country, d.gender, d.employment].filter((x) => x !== NOT_SET).join(" · ") || "—"}</td>}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
                {sortedClients.length > limit && (
                  <div style={{ textAlign: "center", padding: 12 }}>
                    <button className="btn sm" type="button" onClick={() => setLimit((x) => x + PAGE)}>მეტის ჩვენება ({fmtNum(sortedClients.length - limit)} დარჩა)</button>
                  </div>
                )}
              </div>

              <details className="card">
                <summary><h3 style={{ display: "inline" }}>წესები</h3></summary>
                <ol>
                  <li>რეპორტში მხოლოდ გაყიდვების მილსადენის (0) ის გარიგებებია, რომლებიც ახლა გაყიდვის 4 ეტაპიდან ერთზეა: დახარვეზებული, გადასამოწმებელი, გადამოწმებული/პირველი ტრანში, დასრულება. გაუქმებული ხელშეკრულება აქ არ ჩანს.</li>
                  <li>კლიენტი = Bitrix24-ის კონტაქტი. ერთი კონტაქტის ყველა გარიგება ერთ სტრიქონშია; 2+ გარიგება = განმეორებითი კლიენტი. კონტაქტის გარეშე გარიგება ცალკე კლიენტად ითვლება.</li>
                  <li>პერიოდი ფილტრავს ხელშეკრულების გაფორმების თარიღით. თარიღის გარეშე გარიგება გაყიდვად არ ითვლება; ჩანს მხოლოდ მაშინ, როცა პერიოდი არჩეული არ არის და ჩართულია „ხელშეკრულების თარიღის გარეშეც“.</li>
                  <li>ღირებულება = გარიგების ფასი (USD). გადახდილი = Bitrix-ის სია 19 „ჩარიცხვები“, დილზე გატარებული, დაბრუნებების გარეშე. ჩარიცხვები ინახება 2025 წლიდან, ამიტომ ძველ გარიგებებზე გადახდილი სრული არ არის.</li>
                  <li>არხი და არხების ჯგუფი იგივე წესით ითვლება, რაც მარკეტინგის ანალიტიკაში (წყარო + გარიგების ტიპი). ხელშეკრულებამდე დრო — კალენდარული დღეები გარიგების შექმნიდან ხელშეკრულების თარიღამდე.</li>
                  <li>სახელი, ტელეფონი, ელ-ფოსტა და დემოგრაფია (მოქალაქეობა, ქვეყანა, სქესი, დასაქმება) ჩანს მხოლოდ „პერსონალური მონაცემების“ უფლებით. მონაცემი სინქრონიზდება Bitrix24-დან მხოლოდ კითხვით; CRM-ში არაფერი იცვლება.</li>
                </ol>
              </details>
            </>
          )}
        </div>
      )}
    </>
  );
}
