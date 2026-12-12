import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../auth";
import { SortState, SortTh, Kpi, sortRows } from "../../components/ui";
import { projectColor } from "../../lib/brand";
import { canExport, displayPersonName, displayPersonalId, filterSalesStage, productTypeLabel } from "../../lib/domain";
import { downloadCsv, downloadExcel, fmtDay, fmtMoney, fmtNum, fmtPct } from "../../lib/format";
import { EnrichedDeal } from "../../lib/metrics";
import { cancelDeals, changeDay, changeDeals, dealArea, dealValue, monthLabel, monthlyCancellationStats, projectStats, saleDeals } from "../../lib/reports";
import { axisProps, ChartTip, useSales } from "./common";

const PAGE = 50;

function useExports(profile: ReturnType<typeof useAuth>["profile"]) {
  return canExport(profile);
}

function Pager({ page, pages, setPage }: { page: number; pages: number; setPage: (n: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
      <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ წინა</button>
      <span className="small muted">{page + 1} / {pages}</span>
      <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>შემდეგი ›</button>
    </div>
  );
}

function ExportButtons({ filename, sheet, rows }: { filename: string; sheet: string; rows: (string | number | null)[][] }) {
  const { profile } = useAuth();
  if (!useExports(profile)) return null;
  return (
    <>
      <button className="btn sm" onClick={() => downloadCsv(`${filename}.csv`, rows)}>CSV</button>
      <button className="btn sm" onClick={() => downloadExcel(`${filename}.xls`, rows, sheet)}>Excel</button>
    </>
  );
}

function ProjectChart({ rows, valueName }: { rows: { project: string; count: number; value: number }[]; valueName: string }) {
  return (
    <div className="card">
      <h3>პროექტების მიხედვით</h3>
      <div className="sub">რაოდენობა · ფერი პროექტის ბრენდისაა</div>
      <div style={{ height: Math.max(160, rows.length * 34 + 16) }}>
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 44, left: 0, bottom: 4 }} barCategoryGap="22%">
            <CartesianGrid stroke="#eee7cf" horizontal={false} />
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis type="category" dataKey="project" {...axisProps} width={92} interval={0} tick={{ ...axisProps.tick, fontSize: 11, fontWeight: 700 }} />
            <Tooltip content={<ChartTip fmt={(v: number, p: any) => `${v} · ${fmtMoney(p.payload.value)}`} />} cursor={{ fill: "rgba(26,17,32,.05)" }} />
            <Bar dataKey="count" name={valueName} radius={[0, 4, 4, 0]} minPointSize={3}>
              {rows.map((row) => <Cell key={row.project} fill={projectColor(row.project)} />)}
              <LabelList dataKey="count" position="right" style={{ fill: "#1a1120", fontSize: 12, fontWeight: 700 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function ContractsReport() {
  const { base, from, to, openDeal } = useSales();
  const { profile } = useAuth();
  const [mode, setMode] = useState<"all" | "completion">("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "contract_date", dir: -1 });
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [base, from, to, mode, q]);

  const rows = useMemo(() => {
    const sales = filterSalesStage(saleDeals(base, from, to) as EnrichedDeal[], mode);
    const needle = q.trim().toLowerCase();
    const matched = needle ? sales.filter((deal) => [
      deal.id, deal.project, deal.responsible, deal.apartment ?? deal.apartment_no, deal.stageName, deal.source,
      displayPersonName(profile, deal.contact_name), displayPersonalId(profile, deal.personal_id),
    ].some((value) => String(value ?? "").toLowerCase().includes(needle))) : sales;
    return sortRows(matched, sort, (deal, key) => key === "price" ? dealValue(deal) : key === "client" ? displayPersonName(profile, deal.contact_name) : (deal as any)[key]);
  }, [base, from, to, mode, q, sort, profile]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice(page * PAGE, page * PAGE + PAGE);
  const total = rows.reduce((sum, deal) => sum + dealValue(deal), 0);
  const s = (k: string, label: string, right?: boolean) => <SortTh k={k} label={label} sort={sort} setSort={(next) => { setSort(next); setPage(0); }} right={right} />;
  const sheetRows: (string | number | null)[][] = [
    ["#", "პროექტი", "გარიგების/ხელშეკრულების ნომერი", "ეტაპი", "სახელი და გვარი/კომპანიის დასახელება", "პასუხისმგებელი", "პირადი ნომერი/საიდენტიფიკაციო", "ბინის ღირებულება", "ხელშეკრულების გაფორმების თარიღი", "სართული", "ბინის №", "არხი", "რა არხით გაიგო ინფორმაცია"],
    ...rows.map((deal, index) => [
      index + 1, deal.project, deal.id, deal.stageName, displayPersonName(profile, deal.contact_name), deal.responsible,
      displayPersonalId(profile, deal.personal_id), dealValue(deal), deal.contract_date ? fmtDay(deal.contract_date) : "",
      deal.floor ?? "", deal.apartment || deal.apartment_no || "", deal.source, deal.info_channel || deal.channel || "",
    ]),
    ["ჯამი", "", "", "", "", "", "", Math.round(total * 100) / 100, "", "", "", "", ""],
  ];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card">
        <div className="row">
          <div>
            <h3 style={{ margin: 0 }}>გაყიდვების რეპორტი</h3>
            <div className="sub" style={{ margin: "4px 0 0" }}>13 სვეტი, როგორც Bitrix-ის გაყიდვების ამონაწერში. ბინის ცვლილება ამ ჯამში არ შედის.</div>
          </div>
          <span className="spacer" />
          <div className="seg" role="tablist" aria-label="ხელშეკრულების ეტაპები">
            <button className={mode === "all" ? "on" : ""} onClick={() => { setMode("all"); setPage(0); }}>ოთხივე აქტიური ეტაპი</button>
            <button className={mode === "completion" ? "on" : ""} onClick={() => { setMode("completion"); setPage(0); }}>მხოლოდ დასრულება</button>
          </div>
        </div>
        <p className="small muted" style={{ margin: "10px 0 0" }}>დასრულება · გადამოწმებული/პირველი ტრანში · გადასამოწმებელი ხელშეკრულება · დახარვეზებული ხელშეკრულება</p>
      </div>
      <div className="grid g2">
        <Kpi tone="accent" label="ხელშეკრულებები" value={fmtNum(rows.length)} foot={mode === "completion" ? "მხოლოდ ეტაპი „დასრულება“" : "ოთხივე აქტიური ეტაპი"} />
        <Kpi label="ბინების ღირებულება" value={fmtMoney(total)} foot="ჯამი შერჩეულ ჭრილში" />
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input grow" style={{ flex: "1 1 260px" }} placeholder="ძებნა: ნომერი, პროექტი, პასუხისმგებელი, ბინა…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
          <span className="muted small">{rows.length} ხელშეკრულება</span>
          <ExportButtons filename="gayidvebis-reporti" sheet="Sales" rows={sheetRows} />
        </div>
        <div className="table-wrap" style={{ maxHeight: "70vh" }}>
          <table className="t">
            <thead><tr>
              <th>#</th>{s("project", "პროექტი")}{s("id", "გარიგების/ხელშეკრულების ნომერი")}{s("stageName", "ეტაპი")}
              {s("client", "სახელი და გვარი/კომპანიის დასახელება")}{s("responsible", "პასუხისმგებელი")}
              <th>პირადი ნომერი/საიდენტიფიკაციო</th>{s("price", "ბინის ღირებულება", true)}{s("contract_date", "ხელშეკრულების გაფორმების თარიღი")}
              {s("floor", "სართული")}{s("apartment_no", "ბინის №")}{s("source", "არხი")}<th>რა არხით გაიგო ინფორმაცია</th>
            </tr></thead>
            <tbody>
              {view.map((deal, index) => (
                <tr key={deal.id} className="click" onClick={() => openDeal(deal.id)}>
                  <td className="num">{page * PAGE + index + 1}</td>
                  <td>{deal.project}</td>
                  <td className="num">{deal.id}</td>
                  <td>{deal.stageName}</td>
                  <td>{displayPersonName(profile, deal.contact_name)}</td>
                  <td>{deal.responsible}</td>
                  <td className="num">{displayPersonalId(profile, deal.personal_id)}</td>
                  <td className="num r">{fmtMoney(dealValue(deal))}</td>
                  <td className="num">{fmtDay(deal.contract_date)}</td>
                  <td className="num">{deal.floor ?? "—"}</td>
                  <td className="num">{deal.apartment || deal.apartment_no || "—"}</td>
                  <td>{deal.source}</td>
                  <td>{deal.info_channel || deal.channel || "—"}</td>
                </tr>
              ))}
              {!view.length && <tr><td colSpan={13} className="empty">შერჩეულ ჭრილში ხელშეკრულება არ არის</td></tr>}
            </tbody>
            {!!rows.length && <tfoot><tr><td colSpan={7}>ჯამი</td><td className="num r">{fmtMoney(total)}</td><td colSpan={5} /></tr></tfoot>}
          </table>
        </div>
        <Pager page={page} pages={pages} setPage={setPage} />
      </div>
    </div>
  );
}

export function CancellationsReport() {
  const { base, from, to, openDeal } = useSales();
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "contract_cancel_date", dir: -1 });
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [base, from, to, q]);
  const months = useMemo(() => monthlyCancellationStats(base, from, to), [base, from, to]);
  const list = useMemo(() => cancelDeals(base, from, to) as EnrichedDeal[], [base, from, to]);
  const byProject = useMemo(() => projectStats(list), [list]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matched = needle ? list.filter((deal) => [deal.id, deal.project, deal.floor, deal.apartment ?? deal.apartment_no, displayPersonName(profile, deal.contact_name), displayPersonalId(profile, deal.personal_id)]
      .some((value) => String(value ?? "").toLowerCase().includes(needle))) : list;
    return sortRows(matched, sort, (deal, key) => key === "price" ? dealValue(deal) : key === "sqm" ? dealArea(deal) : (deal as any)[key]);
  }, [list, q, sort, profile]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice(page * PAGE, page * PAGE + PAGE);
  const value = list.reduce((sum, deal) => sum + dealValue(deal), 0);
  const sqm = list.reduce((sum, deal) => sum + dealArea(deal), 0);
  const salesCount = months.reduce((sum, month) => sum + month.salesCount, 0);
  const rate = salesCount ? list.length / salesCount : null;
  const s = (k: string, label: string, right?: boolean) => <SortTh k={k} label={label} sort={sort} setSort={(next) => { setSort(next); setPage(0); }} right={right} />;
  const sheetRows: (string | number | null)[][] = [
    ["N", "Deal ID", "Client", "Project", "Deal Type", "Floor", "Apartment", "Sq m", "Price", "Date", "პირადი ნომერი"],
    ...rows.map((deal, index) => [index + 1, deal.id, displayPersonName(profile, deal.contact_name), deal.project, "Cancel", deal.floor ?? "", deal.apartment || deal.apartment_no || "", dealArea(deal), dealValue(deal), deal.contract_cancel_date ? fmtDay(deal.contract_cancel_date) : "", displayPersonalId(profile, deal.personal_id)]),
  ];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ margin: 0 }}>ხელშეკრულების გაუქმების რეპორტი — თვის ჭრილში</h2>
          <p className="muted">გაუქმების თარიღით. მაჩვენებელი იგივე თვის გაყიდვებს ადარებს. ბინის ცვლილება აქ არ შედის.</p>
        </div>
      </div>
      <div className="grid g4">
        <Kpi tone="accent" label="გაუქმება" value={fmtNum(list.length)} foot="შერჩეულ პერიოდში" />
        <Kpi label="გაუქმებული ღირებულება" value={fmtMoney(value)} foot="USD" />
        <Kpi label="გაუქმებული ფართი" value={list.length ? `${fmtNum(sqm, 2)} მ²` : "—"} foot="კვადრატული მეტრი" />
        <Kpi tone="dark" label="გაუქმების მაჩვენებელი" value={fmtPct(rate)} foot={salesCount ? `${list.length} / ${salesCount} გაყიდვა` : "ამ პერიოდში გაყიდვა არ არის"} />
      </div>
      <div className="grid g2">
        <div className="card">
          <h3>თვის ჭრილი</h3>
          <div className="sub">რაოდენობა, ღირებულება, კვ.მ და მაჩვენებელი იმ თვის გაყიდვასთან</div>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>თვე</th><th className="r">გაუქმება</th><th className="r">ღირებულება</th><th className="r">კვ.მ</th><th className="r">გაყიდვა</th><th className="r">მაჩვენებელი</th></tr></thead>
              <tbody>
                {months.map((month) => (
                  <tr key={month.month}>
                    <td>{monthLabel(month.month)}</td>
                    <td className="r">{month.cancelCount}</td>
                    <td className="r">{fmtMoney(month.cancelValue)}</td>
                    <td className="r">{fmtNum(month.cancelSqm, 2)}</td>
                    <td className="r">{month.salesCount}</td>
                    <td className="r">{fmtPct(month.rate)}</td>
                  </tr>
                ))}
                {!months.length && <tr><td colSpan={6} className="empty">ამ პერიოდში გაუქმება არ არის</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <ProjectChart rows={byProject} valueName="გაუქმება" />
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input grow" style={{ flex: "1 1 240px" }} placeholder="ძებნა: Deal ID, პროექტი, ბინა…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
          <span className="muted small">{rows.length} ჩანაწერი</span>
          <ExportButtons filename="gauqmebis-reporti" sheet="Sales Deals" rows={sheetRows} />
        </div>
        <div className="table-wrap" style={{ maxHeight: "70vh" }}>
          <table className="t">
            <thead><tr>
              <th>N</th>{s("id", "Deal ID")}{s("contact_name", "Client")}{s("project", "Project")}<th>Deal Type</th>
              {s("floor", "Floor")}{s("apartment_no", "Apartment")}{s("sqm", "Sq m", true)}{s("price", "Price", true)}
              {s("contract_cancel_date", "Date")}<th>პირადი ნომერი</th>
            </tr></thead>
            <tbody>
              {view.map((deal, index) => (
                <tr key={deal.id} className="click" onClick={() => openDeal(deal.id)}>
                  <td className="num">{page * PAGE + index + 1}</td>
                  <td className="num">{deal.id}</td>
                  <td>{displayPersonName(profile, deal.contact_name)}</td>
                  <td>{deal.project}</td>
                  <td><span className="pill g-cancel">Cancel</span></td>
                  <td className="num">{deal.floor ?? "—"}</td>
                  <td className="num">{deal.apartment || deal.apartment_no || "—"}</td>
                  <td className="num r">{fmtNum(dealArea(deal), 2)}</td>
                  <td className="num r">{fmtMoney(dealValue(deal))}</td>
                  <td className="num">{fmtDay(deal.contract_cancel_date)}</td>
                  <td className="num">{displayPersonalId(profile, deal.personal_id)}</td>
                </tr>
              ))}
              {!view.length && <tr><td colSpan={11} className="empty">გაუქმება ვერ მოიძებნა</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={page} pages={pages} setPage={setPage} />
      </div>
    </div>
  );
}

export function ChangesReport() {
  const { base, from, to, openDeal } = useSales();
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "contract_date", dir: -1 });
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [base, from, to, q]);
  const list = useMemo(() => changeDeals(base, from, to) as EnrichedDeal[], [base, from, to]);
  const byProject = useMemo(() => projectStats(list), [list]);
  const months = useMemo(() => {
    const map = new Map<string, { month: string; count: number; value: number; sqm: number }>();
    for (const deal of list) {
      const month = (changeDay(deal) ?? "").slice(0, 7);
      if (!month) continue;
      const row = map.get(month) ?? { month, count: 0, value: 0, sqm: 0 };
      row.count += 1; row.value += dealValue(deal); row.sqm += dealArea(deal);
      map.set(month, row);
    }
    return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
  }, [list]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matched = needle ? list.filter((deal) => [deal.id, deal.project, deal.changed_deal_id, deal.change_type, deal.apartment ?? deal.apartment_no, displayPersonName(profile, deal.contact_name)].some((value) => String(value ?? "").toLowerCase().includes(needle))) : list;
    return sortRows(matched, sort, (deal, key) => key === "price" ? dealValue(deal) : key === "sqm" ? dealArea(deal) : (deal as any)[key]);
  }, [list, q, sort, profile]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const view = rows.slice(page * PAGE, page * PAGE + PAGE);
  const value = list.reduce((sum, deal) => sum + dealValue(deal), 0);
  const sqm = list.reduce((sum, deal) => sum + dealArea(deal), 0);
  const s = (k: string, label: string, right?: boolean) => <SortTh k={k} label={label} sort={sort} setSort={(next) => { setSort(next); setPage(0); }} right={right} />;
  const sheetRows: (string | number | null)[][] = [
    ["N", "Deal ID", "Client", "Project", "Deal Type", "Type", "Floor", "Apartment", "Sq m", "Price", "Date", "პირადი ნომერი", "საკომისიო", "changed Deal"],
    ...rows.map((deal, index) => [index + 1, deal.id, displayPersonName(profile, deal.contact_name), deal.project, "Change", productTypeLabel(deal.product_type || deal.change_type), deal.floor ?? "", deal.apartment || deal.apartment_no || "", dealArea(deal), dealValue(deal), changeDay(deal) ? fmtDay(changeDay(deal)) : "", displayPersonalId(profile, deal.personal_id), deal.commission ?? "", deal.changed_deal_id ?? ""]),
  ];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div>
        <h2 style={{ margin: "0 0 4px" }}>ბინის ცვლილების რეპორტი</h2>
        <p className="muted">Deal Type = Change. სვოპი და ბინის ცვლილება გაყიდვების ჯამში არ ითვლება, რომ ერთი ბინა ორჯერ არ ჩაითვალოს.</p>
      </div>
      <div className="grid g4">
        <Kpi tone="accent" label="ცვლილება" value={fmtNum(list.length)} foot="შერჩეულ პერიოდში" />
        <Kpi label="ღირებულება" value={fmtMoney(value)} foot="USD · გაყიდვას არ ემატება" />
        <Kpi label="ფართი" value={list.length ? `${fmtNum(sqm, 2)} მ²` : "—"} foot="კვადრატული მეტრი" />
        <Kpi tone="dark" label="პროექტი" value={fmtNum(byProject.length)} foot="სადაც ცვლილება დაფიქსირდა" />
      </div>
      <div className="grid g2">
        <div className="card">
          <h3>თვის ჭრილი</h3>
          <div className="sub">თვე ზემოთა პერიოდის ფილტრიდან იღება</div>
          <table className="t">
            <thead><tr><th>თვე</th><th className="r">ცვლილება</th><th className="r">ღირებულება</th><th className="r">კვ.მ</th></tr></thead>
            <tbody>
              {months.map((month) => <tr key={month.month}><td>{monthLabel(month.month)}</td><td className="r">{month.count}</td><td className="r">{fmtMoney(month.value)}</td><td className="r">{fmtNum(month.sqm, 2)}</td></tr>)}
              {!months.length && <tr><td colSpan={4} className="empty">ამ პერიოდში ბინის ცვლილება არ არის</td></tr>}
            </tbody>
          </table>
        </div>
        <ProjectChart rows={byProject} valueName="ცვლილება" />
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input grow" style={{ flex: "1 1 240px" }} placeholder="ძებნა: Deal ID, პროექტი, changed Deal…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
          <span className="muted small">{rows.length} ჩანაწერი</span>
          <ExportButtons filename="binis-cvlileba" sheet="Sales Deals" rows={sheetRows} />
        </div>
        <div className="table-wrap" style={{ maxHeight: "70vh" }}>
          <table className="t">
            <thead><tr>
              <th>N</th>{s("id", "Deal ID")}{s("contact_name", "Client")}{s("project", "Project")}<th>Deal Type</th>
              {s("change_type", "Type")}{s("floor", "Floor")}{s("apartment_no", "Apartment")}{s("sqm", "Sq m", true)}
              {s("price", "Price", true)}{s("contract_date", "Date")}<th>პირადი ნომერი</th>{s("commission", "საკომისიო", true)}{s("changed_deal_id", "changed Deal")}
            </tr></thead>
            <tbody>
              {view.map((deal, index) => (
                <tr key={deal.id} className="click" onClick={() => openDeal(deal.id)}>
                  <td className="num">{page * PAGE + index + 1}</td>
                  <td className="num">{deal.id}</td>
                  <td>{displayPersonName(profile, deal.contact_name)}</td>
                  <td>{deal.project}</td>
                  <td><span className="pill g-change">Change</span></td>
                  <td>{productTypeLabel(deal.product_type || deal.change_type)}</td>
                  <td className="num">{deal.floor ?? "—"}</td>
                  <td className="num">{deal.apartment || deal.apartment_no || "—"}</td>
                  <td className="num r">{fmtNum(dealArea(deal), 2)}</td>
                  <td className="num r">{fmtMoney(dealValue(deal))}</td>
                  <td className="num">{fmtDay(changeDay(deal))}</td>
                  <td className="num">{displayPersonalId(profile, deal.personal_id)}</td>
                  <td className="num r">{deal.commission == null ? "—" : fmtMoney(deal.commission)}</td>
                  <td className="num">{deal.changed_deal_id ? <button className="btn sm ghost" onClick={(event) => { event.stopPropagation(); openDeal(Number(deal.changed_deal_id)); }}>{deal.changed_deal_id}</button> : "—"}</td>
                </tr>
              ))}
              {!view.length && <tr><td colSpan={14} className="empty">ბინის ცვლილება ვერ მოიძებნა</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={page} pages={pages} setPage={setPage} />
      </div>
    </div>
  );
}
