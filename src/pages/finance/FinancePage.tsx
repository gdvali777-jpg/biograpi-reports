import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { Kpi, Loading, Tabs } from "../../components/ui";
import { canSeeReport, type ReportKey } from "../../lib/domain";
import { api } from "../../lib/api";
import { go } from "../../router";
import { ChartTip, SERIES, axisProps } from "../sales/common";
import { OverdueTranchesReport } from "./OverdueTranches";
import { PriceCheckReport } from "./PriceCheck";
import {
  BANK_LABEL, DEFAULT_FILTERS, FINANCE_YEAR, MONTHS_KA, MONTHS_SHORT_KA, amountOf, bList, buildReport, dateKa, lastDataMonth, money,
  amount2, count, currentFinanceMonth, monthLabel, parseRows, pct, pctText, prepare, round2,
  type BSort, type BankFilter, type Currency, type Filters, type Prepared,
} from "../../lib/financePayments";

type Tab = "payments" | "overdue" | "prices";
const TABS: [Tab, string, ReportKey][] = [
  ["payments", "ჩარიცხვები: დილი დანიშნულებაში", "finance_payments"],
  ["overdue", "ვადაგადაცილებული პირველი ტრანშები", "finance_overdue_tranches"],
  ["prices", "ფასების გადამოწმება", "finance_price_check"],
];

export function FinancePage({ tab }: { tab: string }) {
  const { profile } = useAuth();
  const visibleTabs = TABS.filter(([, , report]) => canSeeReport(profile, report));
  const allowed = useMemo(() => new Set(visibleTabs.map(([key]) => key)), [profile]);
  useEffect(() => {
    if (visibleTabs.length && !allowed.has(tab as Tab)) go(`/finance/${visibleTabs[0][0]}`);
  }, [tab, profile]);
  const t = (allowed.has(tab as Tab) ? tab : visibleTabs[0]?.[0] ?? "payments") as Tab;
  return (
    <>
      {visibleTabs.length > 1 && <Tabs<Tab> value={t} onChange={(value) => go(`/finance/${value}`)} items={visibleTabs.map(([key, label]) => [key, label])} />}
      {!visibleTabs.length && (
        <>
          <div className="page-head"><div><h1>ფინანსები</h1></div></div>
          <div className="empty">ამ ანგარიშებზე წვდომა არ გაქვთ. სუპერ ადმინს შეუძლია რეპორტის ჩართვა.</div>
        </>
      )}
      {t === "payments" && allowed.has("payments") && <PaymentsReport />}
      {t === "overdue" && allowed.has("overdue") && <OverdueTranchesReport />}
      {t === "prices" && allowed.has("prices") && <PriceCheckReport />}
    </>
  );
}

const BANKS: [BankFilter, string][] = [["all", "ყველა ბანკი"], ["BOG", "BOG"], ["TBC", "TBC"], ["unknown", "ბანკი უცნობია"]];
const SORTS: [BSort, string][] = [["amount", "თანხით"], ["date", "თარიღით"], ["payer", "გადამხდელით"]];

function PaymentsReport() {
  const [state, setState] = useState<{ loading: boolean; prepared?: Prepared; synced?: string | null; error?: string }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    api.financePayments(FINANCE_YEAR)
      .then((payload) => { if (alive) setState({ loading: false, prepared: prepare(parseRows(payload.rows)), synced: payload.synced_at }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : String(e) }); });
    return () => { alive = false; };
  }, [attempt]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ჩარიცხვები {FINANCE_YEAR}: დილი დანიშნულებაში</h1>
          <p className="muted">
            Bitrix CRM · სია 19 „ჩარიცხვები“{state.synced ? ` · მონაცემები ${dateKa(state.synced.slice(0, 10))}` : ""} · შემოსული ჩარიცხვები, სადაც ამონაწერის დანიშნულებაში დილის/ხელშეკრულების ნომერი არ წერია
          </p>
        </div>
      </div>
      {state.loading && <Loading />}
      {state.error && (
        <div className="empty">
          მონაცემი ვერ ჩაიტვირთა: {state.error}{" "}
          <button className="btn sm" onClick={() => setAttempt((x) => x + 1)}>თავიდან ცდა</button>
        </div>
      )}
      {state.prepared && !state.prepared.totalRows && (
        <div className="empty">{FINANCE_YEAR} წლის ჩარიცხვები ჯერ არ ჩატვირთულა. სია 19 სინქრონიზაციისას (დღეში ერთხელ) იტვირთება.</div>
      )}
      {state.prepared && state.prepared.totalRows > 0 && <PaymentsBody p={state.prepared} />}
    </>
  );
}

function PaymentsBody({ p }: { p: Prepared }) {
  // თვიდან / თვემდე — ნაგულისხმევად მიმდინარე თვე (GD 18.12.2026); სიაში ბოლო მონაცემის თვემდე, მინიმუმ მიმდინარემდე.
  const current = currentFinanceMonth();
  const last = Math.max(lastDataMonth(p), current);
  const defaults: Filters = { ...DEFAULT_FILTERS, from: current, to: current };
  const [f, setF] = useState<Filters>(defaults);
  const set = (patch: Partial<Filters>) => setF((cur) => {
    const next = { ...cur, ...patch };
    if (next.from > next.to) { if (patch.from !== undefined) next.to = next.from; else next.from = next.to; }
    return next;
  });
  const r = useMemo(() => buildReport(p, f), [p, f]);
  const c: Currency = f.currency;
  const fmt = (x: number) => money(x, c);
  const T = r.total;
  const periodText = `${MONTHS_KA[f.from - 1]} – ${monthLabel(f.to, p.lastDate)}`;

  const chart = r.months.map((m) => ({
    label: MONTHS_SHORT_KA[m.month - 1],
    c: m.bucket.c,
    ab: m.bucket.a + m.bucket.b,
    cTx: round2(pct(m.bucket.c, m.bucket.tx)),
    cAmt: round2(pct(m.bucket.cAmount, m.bucket.amount)),
  }));

  return (
    <div className="stack">
      <div className="card">
        <h3>ფილტრები</h3>
        <div className="filters" role="search">
          <div className="seg" role="group" aria-label="ვალუტა">
            {(["usd", "gel"] as Currency[]).map((x) => <button key={x} className={c === x ? "on" : ""} onClick={() => set({ currency: x })}>{x === "usd" ? "USD ($)" : "GEL (₾)"}</button>)}
          </div>
          <div className="seg" role="group" aria-label="ბანკი">
            {BANKS.map(([k, label]) => <button key={k} className={f.bank === k ? "on" : ""} onClick={() => set({ bank: k })}>{label}</button>)}
          </div>
          <label className="field">თვიდან{" "}
            <select className="input" value={f.from} onChange={(e) => set({ from: Number(e.target.value) })}>
              {Array.from({ length: last }, (_, i) => <option key={i + 1} value={i + 1}>{MONTHS_KA[i]}</option>)}
            </select>
          </label>
          <label className="field">თვემდე{" "}
            <select className="input" value={f.to} onChange={(e) => set({ to: Number(e.target.value) })}>
              {Array.from({ length: last }, (_, i) => <option key={i + 1} value={i + 1}>{monthLabel(i + 1, p.lastDate)}</option>)}
            </select>
          </label>
          <button className="btn sm" onClick={() => setF(defaults)}>გაწმენდა</button>
        </div>
        <p className="muted small">არჩეული: {c === "usd" ? "USD" : "GEL"} · {BANKS.find(([k]) => k === f.bank)?.[1]} · {periodText}</p>
      </div>

      <p>
        ფილტრების შემდეგ {count(T.tx)} ტრანზაქციიდან {count(T.c)} ({pctText(pct(T.c, T.tx))}) ამონაწერის დანიშნულებაში დილის ნომერს არ შეიცავს — ეს {fmt(T.cAmount)}-ია ({pctText(pct(T.cAmount, T.amount))}).
      </p>

      <div className="grid g4">
        <Kpi label="ტრანზაქცია" value={count(T.tx)} foot={`A: ${count(T.a)} · B: ${count(T.b)} · C: ${count(T.c)}`} />
        <Kpi label="ჯამური თანხა" value={<Amount text={fmt(T.amount)} />} foot={periodText} />
        <Kpi label="დილი არ არის მითითებული (C)" value={<Amount text={`${count(T.c)} · ${pctText(pct(T.c, T.tx))}`} />} foot="ტრანზაქციების წილი" tone="accent" />
        <Kpi label="C-ს თანხა" value={<Amount text={fmt(T.cAmount)} />} foot={`${pctText(pct(T.cAmount, T.amount))} ჯამიდან`} />
      </div>

      <h2>თვეების დინამიკა</h2>
      <div className="grid g2">
        <div className="card">
          <h3>ტრანზაქციები თვეების მიხედვით</h3>
          <div className="sub">წითელი — C (დილი არ არის მითითებული) · შავი — A+B (ნომერი დანიშნულებაში)</div>
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
                <CartesianGrid stroke="#eee7cf" vertical={false} />
                <XAxis dataKey="label" {...axisProps} interval={0} />
                <YAxis {...axisProps} allowDecimals={false} width={44} tickFormatter={(v: number) => count(v)} />
                <Tooltip content={<ChartTip fmt={(v: number) => count(v)} />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
                <Bar dataKey="c" stackId="s" name="C — დილი არ არის მითითებული" isAnimationActive={false} maxBarSize={48} fill={SERIES.accent} />
                <Bar dataKey="ab" stackId="s" name="A+B — ნომერი დანიშნულებაში" isAnimationActive={false} maxBarSize={48} fill={SERIES.primary} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h3>C-ს წილი</h3>
          <div className="sub">წითელი — C % ტრანზაქციებით · შავი — C % თანხით</div>
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee7cf" vertical={false} />
                <XAxis dataKey="label" {...axisProps} interval={0} />
                <YAxis {...axisProps} width={44} tickFormatter={(v: number) => `${v}%`} />
                <Tooltip content={<ChartTip fmt={(v: number) => pctText(v)} />} />
                <Line dataKey="cTx" name="C % ტრანზაქციებით" isAnimationActive={false} stroke={SERIES.accent} strokeWidth={2} dot={{ r: 3 }} />
                <Line dataKey="cAmt" name="C % თანხით" isAnimationActive={false} stroke={SERIES.primary} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <h2>თვეების ცხრილი</h2>
      <div className="card table-wrap">
        <table className="t">
          <thead><tr><th>თვე</th><th className="r">ტრანზაქცია</th><th className="r">თანხა</th><th className="r">A</th><th className="r">B</th><th className="r">C</th><th className="r">C %</th><th className="r">C თანხა</th><th className="r">C % თანხა</th></tr></thead>
          <tbody>
            {r.months.map((m) => <BucketRow key={m.month} label={m.label} b={m.bucket} fmt={fmt} />)}
            <BucketRow label="სულ არჩეული პერიოდი" b={T} fmt={fmt} strong />
          </tbody>
        </table>
        <p className="muted small">A — დანიშნულებაში წერია გატარებული დილი · B — წერია სხვა ნომერი · C — ნომერი არ წერია</p>
      </div>

      <h2>C ბანკების მიხედვით და შემადგენლობა</h2>
      <div className="card table-wrap">
        <table className="t">
          <thead><tr><th>ბანკი</th><th className="r">ტრანზაქცია</th><th className="r">თანხა</th><th className="r">C</th><th className="r">C %</th><th className="r">C თანხა</th><th className="r">C % თანხა</th></tr></thead>
          <tbody>
            {r.banks.map((b) => (
              <tr key={b.bank}>
                <td>{BANK_LABEL[b.bank]}</td><td className="r num">{count(b.bucket.tx)}</td><td className="r num">{fmt(b.bucket.amount)}</td>
                <td className="r num">{count(b.bucket.c)}</td><td className="r num">{pctText(pct(b.bucket.c, b.bucket.tx))}</td>
                <td className="r num">{fmt(b.bucket.cAmount)}</td><td className="r num">{pctText(pct(b.bucket.cAmount, b.bucket.amount))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">ბანკის ცხრილი ყველა ბანკს აჩვენებს არჩეულ პერიოდში; შემადგენლობა ეხება არჩეულ ბანკსაც</p>
      </div>
      <div className="card">
        <h3>C-ს შემადგენლობა</h3>
        {!r.composition.length && <div className="muted">C ტრანზაქცია არ არის.</div>}
        {r.composition.map((x, i) => {
          const max = r.composition[0].amount || 1;
          return (
            <div key={x.kind} style={{ display: "grid", gridTemplateColumns: "minmax(140px,240px) 1fr 250px", gap: 12, alignItems: "center", padding: "5px 0" }}>
              <span className={i === 0 ? "" : "muted"}>{x.label}</span>
              <span style={{ height: 6, borderRadius: 3, background: "var(--bl-warm-200)", position: "relative", overflow: "hidden" }}>
                <span style={{ position: "absolute", inset: 0, width: `${(x.amount / max) * 100}%`, background: i === 0 ? SERIES.accent : "#e7b9b4", borderRadius: 3 }} />
              </span>
              <span className="num" style={{ textAlign: "right" }}>{fmt(x.amount)} <span className="muted small">· {count(x.tx)} ტრანზაქცია</span></span>
            </div>
          );
        })}
      </div>

      <TopPayers rows={r.topPayers} fmt={fmt} />
      <BList report={r} c={c} fmt={fmt} />
      <Rules p={p} />
    </div>
  );
}

/** KPI-ში გრძელი თანხა ერთ ხაზზე. */
function Amount({ text }: { text: string }) {
  return <span style={{ whiteSpace: "nowrap", fontSize: "0.78em" }}>{text}</span>;
}

function BucketRow({ label, b, fmt, strong }: { label: string; b: ReturnType<typeof buildReport>["total"]; fmt: (x: number) => string; strong?: boolean }) {
  const s = strong ? { fontWeight: 700 } : undefined;
  return (
    <tr style={s}>
      <td>{label}</td><td className="r num">{count(b.tx)}</td><td className="r num">{fmt(b.amount)}</td><td className="r num">{count(b.a)}</td><td className="r num">{count(b.b)}</td>
      <td className="r num" style={{ fontWeight: 700 }}>{count(b.c)}</td><td className="r num">{pctText(pct(b.c, b.tx))}</td>
      <td className="r num">{fmt(b.cAmount)}</td><td className="r num">{pctText(pct(b.cAmount, b.amount))}</td>
    </tr>
  );
}

function TopPayers({ rows, fmt }: { rows: { payer: string; tx: number; amount: number }[]; fmt: (x: number) => string }) {
  const [all, setAll] = useState(false);
  const list = all ? rows : rows.slice(0, 10);
  return (
    <>
      <h2>C — უდიდესი გადამხდელები</h2>
      <div className="card table-wrap">
        <table className="t">
          <thead><tr><th className="r" style={{ width: 48 }}>#</th><th>გადამხდელი</th><th className="r">ტრანზაქცია</th><th className="r">თანხა</th></tr></thead>
          <tbody>{list.map((x, i) => <tr key={`${x.payer}-${i}`}><td className="r num">{i + 1}</td><td>{x.payer}</td><td className="r num">{count(x.tx)}</td><td className="r num">{fmt(x.amount)}</td></tr>)}</tbody>
        </table>
        <p className="muted small">
          მხოლოდ დილის გარეშე ჩარიცხვები; ცხრილი ეყრდნობა C-ს {count(rows.length)} უდიდეს გადამხდელს არჩეული ფილტრებით
          {rows.length > 10 && <> · <button className="btn sm" onClick={() => setAll((x) => !x)}>{all ? "პირველი 10" : `ყველას ჩვენება (${rows.length})`}</button></>}
        </p>
      </div>
    </>
  );
}

function BList({ report, c, fmt }: { report: ReturnType<typeof buildReport>; c: Currency; fmt: (x: number) => string }) {
  const [sort, setSort] = useState<BSort>("amount");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const top = useMemo(() => report.b.slice(0, 120), [report]);
  const base = all || q.trim() ? report.b : top;
  const list = useMemo(() => bList(base, c, sort, q), [base, c, sort, q]);
  const topAmount = top.reduce((s, t) => s + amountOf(t, c), 0);
  return (
    <>
      <h2>B — დანიშნულებაში სხვა ნომერია, ვიდრე გატარებული დილი</h2>
      <div className="card">
        <div className="filters" role="search">
          <div className="seg" role="group" aria-label="დალაგება">
            {SORTS.map(([k, label]) => <button key={k} className={sort === k ? "on" : ""} onClick={() => setSort(k)}>{label}</button>)}
          </div>
          <input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ძებნა: გადამხდელი, ტექსტი ან ნომერი" aria-label="ძებნა B სიაში" />
        </div>
        <p className="muted small">
          {all || q.trim()
            ? `ნაჩვენებია ${count(list.length)} B ტრანზაქცია; სულ B — ${count(report.b.length)}.`
            : `ნაჩვენებია ${count(top.length)} უდიდესი B ტრანზაქცია (B თანხის ${pctText(pct(topAmount, report.bAmount))}); სულ B — ${count(report.b.length)} ტრანზაქცია.`}
          {q.trim() ? ` ნაპოვნი: ${count(list.length)}` : ""}
        </p>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>თარიღი</th><th>გადამხდელი</th><th>დანიშნულება</th><th>ნომერი დანიშნულებაში</th><th>გატარებული დილი</th><th>ბანკი</th><th className="r">თანხა</th></tr></thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.key}>
                  <td className="num">{dateKa(t.date)}</td><td>{t.payer || "—"}</td><td style={{ maxWidth: 260 }}>{t.purpose}</td>
                  <td className="num">{t.numbers.join(", ")}</td><td className="num">{t.linked.length ? t.linked.join(", ") : "—"}</td>
                  <td>{t.bank === "unknown" ? "—" : t.bank}</td><td className="r num">{fmt(amountOf(t, c))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!q.trim() && report.b.length > top.length && (
          <button className="btn sm" onClick={() => setAll((x) => !x)}>{all ? `უდიდესი ${top.length}` : `ყველას ჩვენება (${count(report.b.length)})`}</button>
        )}
      </div>
    </>
  );
}

function Rules({ p }: { p: Prepared }) {
  const e = p.excluded;
  const line = (rows: number, usd: number, gel: number) => `${count(rows)} სტრიქონი, ${amount2(usd)} USD / ${amount2(gel)} GEL`;
  const kept = p.txs.length;
  const keptUsd = p.txs.reduce((s, t) => s + t.usd, 0);
  const keptGel = p.txs.reduce((s, t) => s + t.gel, 0);
  return (
    <details className="card">
      <summary><h3 style={{ display: "inline" }}>წესები და დაშვებები</h3></summary>
      <h4>1. მონაცემები და განსაზღვრებები</h4>
      <ol>
        <li>წყარო: Bitrix24 CRM (crm.biograpi.ge), სია 19 „ჩარიცხვები“, {FINANCE_YEAR} წელი — ჩარიცხვის თარიღით. სინქრონიზაცია დღეში ერთხელ, მხოლოდ კითხვით. სულ {count(p.totalRows)} სტრიქონი; ბოლო ჩარიცხვა {p.lastDate ? dateKa(p.lastDate) : "—"}.</li>
        <li>ტრანზაქცია = უნიკალური საბანკო ჩარიცხვა (bank_payment_id). თუ ცარიელია, ტრანზაქცია = CRM სტრიქონის ID. რამდენიმე დილზე გაყოფილი ჩარიცხვა ერთხელ ითვლება, მისი ყველა სტრიქონის თანხა ჯამდება.</li>
        <li>თვე = ჩარიცხვის თარიღი. ბანკი = BANK_TYPE (BOG / TBC); თუ ცარიელია, „ბანკი უცნობია“ (ძირითადად ხელით შეყვანილი ჩარიცხვები).</li>
        <li>მიმდინარე თვე ნაწილობრივია (ბოლო ჩარიცხვის თარიღამდე), ამიტომ სრულ თვეებს პირდაპირ ვერ შევადარებთ.</li>
      </ol>
      <h4>2. გამორიცხვები (ყველა მაჩვენებელში, ჯამებშიც)</h4>
      <ol>
        <li>დაბრუნებები (უკუგატარება = Yes): {line(e.refund.rows, e.refund.usd, e.refund.gel)}.</li>
        <li>დილზე #81338 („ვერ ნაპოვნი“) გატარებული სტრიქონები: {line(e.placeholder.rows, e.placeholder.usd, e.placeholder.gel)}. გაყოფილი ტრანზაქციიდან მხოლოდ ეს სტრიქონები გამოირიცხება.</li>
        <li>ტესტური სტრიქონები (გადამხდელი „test …“): {line(e.test.rows, e.test.usd, e.test.gel)}.</li>
        <li>გამავალი თანხები (სვეტი „თანხის გასვლა“): {line(e.outflow.rows, e.outflow.usd, e.outflow.gel)}.</li>
        <li>დარჩა {count(kept)} ტრანზაქცია ({count(p.keptRows)} სტრიქონი): {amount2(keptUsd)} USD / {amount2(keptGel)} GEL.</li>
      </ol>
      <h4>3. კლასები A / B / C — მხოლოდ საბანკო ამონაწერის დანიშნულების ტექსტით</h4>
      <ol>
        <li>A — დანიშნულებაში წერია CRM-ში გატარებული დილის ნომერი (86230, #86230, N86230, „ხელშეკრულება 86230“); გაყოფილი ჩარიცხვისას საკმარისია ერთ-ერთი დილი.</li>
        <li>B — დანიშნულებაში დილისმაგვარი ნომერი წერია, მაგრამ გატარებულისგან განსხვავდება (შეცდომა, ძველი/გაუქმებული ხელშეკრულება, მეორე დილი) ან დილი CRM-ში საერთოდ არ არის გატარებული. B შეცდომას არ ნიშნავს, მხოლოდ გასამოწმებელია.</li>
        <li>C — „დილი არ არის მითითებული“: დანიშნულებაში დილის ნომერი არ წერია; ცარიელი დანიშნულებაც C-შია.</li>
        <li>დილის ნომერი = 4–6 ციფრიანი რიცხვი, მათ შორის # / N / № / „ხელშ.“ / contract / agr პრეფიქსით და ტექსტთან მიწებებული. 10 ან 12 ციფრიანი რიცხვი იყოფა ორ დილად, თუ ნაწილი ცნობილი დილია.</li>
        <li>არ ითვლება დილად: 11-ციფრიანი პირადი ნომრები, IBAN/ანგარიშის ნომრები, სასაკადასტრო კოდები, თარიღები, ათწილადები (თანხა, კურსი), წლები 2019–2031, ტელეფონები, ნულით დაწყებული რიცხვები, სისტემური კოდები (ROC/RFB/PMI/document_id, ბარათის კოდი), ბინის ნომრები („ბინა 1149“).</li>
        <li>ვალუტასთან მიწებებული რიცხვი (5000 $, 2000 დოლარის, 1000 USD) თანხად ითვლება და არა დილად, თუ წინ „ხელშ/#/N/contract“ ტიპის სიტყვა არ უძღვის.</li>
      </ol>
      <h4>4. ვალუტა</h4>
      <ol>
        <li>USD და GEL ცალ-ცალკე ჯამდება CRM-ში ჩაწერილი მნიშვნელობებით; GEL USD-დან არ არის გადათვლილი, ამიტომ GEL/USD თანაფარდობა ჩარიცხვის დღის კურსს ასახავს.</li>
        <li>თანხები 2 ათწილადით, ათასები მძიმით გამოყოფილი (66,893,385.86). დილის ნომერი ID-ა და მძიმით არ გამოიყოფა.</li>
      </ol>
      <h4>5. შეზღუდვები</h4>
      <ol>
        <li>კლასიფიკაცია ავტომატურია და ზუსტი არ არის. დაზიანებული ან გაყოფილი ნომერი შეიძლება C-ში მოხვდეს; ბინის ნომერი ან თანხა 4–6 ციფრით შეიძლება დილად ჩაითვალოს (B); შემთხვევითი დამთხვევა A-ში.</li>
        <li>ძველი ხელშეკრულების ნომერი შეიძლება გაუქმებულ დილს ეკუთვნოდეს; ასეთი ჩარიცხვა B-შია, მაგრამ შეცდომა არ არის.</li>
        <li>ფილტრები მხოლოდ ხედს ცვლის და არაფერს ინახავს; CRM-ში არაფერი იცვლება.</li>
      </ol>
    </details>
  );
}
