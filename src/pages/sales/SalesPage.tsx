import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { channelFilterOptions, enrich } from "../../lib/metrics";
import { makeCalendar } from "../../lib/worktime";
import { EARLIEST_DATA_MONTH, buildMonthGroups, monthKeyOf } from "../../lib/monthPicker";
import { salesPeriodRange, salesQueryFromDays } from "../../lib/salesRange";
import { GROUP_LABEL, GROUP_ORDER, Group } from "../../lib/types";
import { canSeeModule, canSeeReport, isCancelDeal, isChangeDeal, isSaleDeal, projectAllowed, type ReportKey } from "../../lib/domain";
import { MonthPicker } from "../../components/MonthPicker";
import { DataFreshness } from "../../components/DataFreshness";
import { Alert, Loading, Tabs, useAsync } from "../../components/ui";
import { useAuth } from "../../auth";
import { SalesContext } from "./common";
import { Overview } from "./Overview";
import { DealsTable } from "./DealsTable";
import { Timing } from "./Timing";
import { FunnelView } from "./FunnelView";
import { DealDrawer } from "./DealDrawer";
import { ContractsReport, CancellationsReport, ChangesReport } from "./LivingReports";
import { BookingSlaReport } from "./BookingSlaReport";
import { ContactDeals } from "./ContactDeals";
import { ColdLeads } from "./ColdLeads";
import { go } from "../../router";
import { salesGroupView, type SalesGroupKey } from "../../lib/salesGroups";
import { listSourceOptions, matchesSource, sourceKey } from "../../lib/sourceFilter";
import { createdSalesDeals, isSalesPipelineDeal } from "../../lib/salesPipeline";
import { isContractSale, openCloseDate } from "../../lib/monthClose";
import { localDay } from "../../lib/format";
import { SourceMultiSelect } from "../../components/SourceMultiSelect";
import { isTrashStage } from "../../lib/trash";

const SALES_PERIOD_EXTRAS = [
  { value: "month", label: "მიმდინარე თვე" },
  { value: "prev", label: "წინა თვე" },
  { value: "30", label: "ბოლო 30 დღე" },
  { value: "90", label: "ბოლო 90 დღე" },
  { value: "year", label: "მიმდინარე წელი" },
  { value: "all", label: "მთელი პერიოდი" },
  { value: "custom", label: "თარიღები…" },
];

type Tab = "overview" | "deals" | "timing" | "funnel" | "report" | "cancellations" | "changes" | "booking" | "contact_deals" | "cold_leads";
// მესამე ველი: რეპორტის გასაღები, ან null = მოდულის დონის ჩანართი (ჩანს sales მოდულის ყველა მომხმარებელს).
const TABS: [Tab, string, ReportKey | null][] = [
  ["overview", "მიმოხილვა", "overview"],
  ["funnel", "Sales Funnel", "funnel"],
  ["timing", "ლიდის / ციკლის დრო", "lead_cycle"],
  ["deals", "გარიგებები", "deals"],
  ["report", "გაყიდვების რეპორტი", "sales_report"],
  ["cancellations", "გაუქმებები", "cancellations_report"],
  ["changes", "ბინის ცვლილება", "apartment_changes_report"],
  ["booking", "ჯავშანი / SLA", "booking_sla"],
  // 15.12.2026: საკუთარი რეპორტ-გასაღები. RPC ამოწმებს has_module('sales') + has_report('contact_deals'), პროექტის სკოპით.
  ["contact_deals", "კონტაქტის გარიგებები", "contact_deals"],
  // 16.12.2026: Cold Leads — 2023 წლიდან მთელი ბაზა. RPC ამოწმებს has_module('sales') + has_report('cold_leads').
  ["cold_leads", "Cold Leads", "cold_leads"],
];

function tabVisible(profile: Parameters<typeof canSeeReport>[0], report: ReportKey | null): boolean {
  return report === null ? canSeeModule(profile, "sales") : canSeeReport(profile, report);
}

/** ორი ზოლი: ჯგუფები და მიმდინარე ჯგუფის ჩანართები. ჯგუფზე დაჭერა ხსნის მის პირველ ხილულ ჩანართს. */
function SalesTabs({ value, visible }: { value: Tab; visible: [Tab, string, ReportKey | null][] }) {
  const v = salesGroupView<Tab>(visible.map(([key, label]) => [key, label]), value);
  const firstOf = new Map(v.groups.map((g) => [g.key, g.first]));
  return (
    <div className="sales-tabs">
      <Tabs<string> value={v.current ?? ""} onChange={(g) => { const first = firstOf.get(g as SalesGroupKey); if (first) go(`/sales/${first}`); }}
        items={v.groups.map((g) => [g.key, g.label])} />
      {v.sub.length > 0 && <div className="tabs-sub"><Tabs<Tab> value={value} onChange={(t) => go(`/sales/${t}`)} items={v.sub} /></div>}
    </div>
  );
}

export function SalesPage({ tab }: { tab: string }) {
  return <SalesWorkspace tab={tab} />;
}

function SalesWorkspace({ tab }: { tab: string }) {
  const { profile } = useAuth();
  const visibleTabs = TABS.filter(([, , report]) => tabVisible(profile, report));
  const [force, setForce] = useState(0);
  const [period, setPeriod] = useState("month");
  const [[from, to], setRange] = useState<[string, string]>(() => salesPeriodRange("month"));
  const res = useAsync(async () => {
    // includeActiveBooked ტოვებს ღია ჯავშანს და UC_JZUOYF-ს თვის ფანჯრის გარეთაც. ისტორია since-ით არ იჭრება.
    const data = await api.salesData(force > 0, salesQueryFromDays(from, to, true));
    return { data, from, to };
  }, [force, from, to]);
  const [project, setProject] = useState("");
  const [resp, setResp] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const [channel, setChannel] = useState("");
  const [grp, setGrp] = useState<"" | Group>("");
  const [dealId, setDealId] = useState<number | null>(null);

  const loaded = res.data && res.data.from === from && res.data.to === to ? res.data.data : undefined;
  const cal = useMemo(() => loaded ? makeCalendar(loaded.settings.work_schedule, loaded.holidays) : null, [loaded]);
  const all = useMemo(() => {
    if (!loaded || !cal) return [];
    performance.mark("sales:enrich-start");
    const r = enrich(loaded, cal);
    performance.mark("sales:enrich-end");
    return r;
  }, [loaded, cal]);
  useEffect(() => { if (loaded) requestAnimationFrame(() => performance.mark("sales:rendered")); }, [loaded]);
  const scoped = useMemo(() => all.filter((d) => projectAllowed(profile, d.project)), [all, profile]);
  const opts = useMemo(() => {
    const u = (f: (d: typeof scoped[number]) => string) => [...new Set(scoped.map(f))].sort((a, b) => a.localeCompare(b, "ka"));
    return { projects: u((d) => d.project), resp: u((d) => d.responsible), channels: channelFilterOptions(scoped) };
  }, [scoped]);
  const sourceOptions = useMemo(() => listSourceOptions(scoped), [scoped]);
  const earliestMonth = monthKeyOf(loaded?.settings.sync.since ?? "") ?? EARLIEST_DATA_MONTH;
  const monthGroups = useMemo(() => buildMonthGroups(new Date(), { earliest: earliestMonth }), [earliestMonth]);
  // თარიღის გარდა ყველა ფილტრი. პროექტის სკოპი როლიდან მოდის.
  // წყარო იფილტრება source_name-ზე: ცარიელი არჩევანი = ყველა, არაცარიელი = OR.
  const base = useMemo(() => scoped.filter((d) => (!project || d.project === project) && (!resp || d.responsible === resp)
    && matchesSource(sourceKey(d.source_name), sources) && (!channel || d.channelLabel === channel)), [scoped, project, resp, sources, channel]);
  const inRange = (day: string | null) => !!day && (!from || day >= from) && (!to || day <= to);
  // ლიდები / ფანელი / კვირის სვეტი / გარიგებების ცხრილი / ტაიმინგი — შექმნის თარიღით, მხოლოდ მილსადენი 0.
  // იგივე ჭრილია, რაც marketing_deal_attribution-ის `d.category_id = 0`. გაუქმება base-ზე რჩება.
  const deals = useMemo(() => createdSalesDeals(base, from, to, grp), [base, from, to, grp]);
  // გაყიდვა = ოთხი აქტიური ხელშეკრულების ეტაპი. გაუქმება და ბინის ცვლილება ჯამში არ შედის.
  // თვის დახურვა (17.12.2026): ხელშეკრულების თარიღის თვე M ითვლება ეტაპით M+1-ის 7 რიცხვის ბოლოს; მიმდინარე თვე — ამჟამინდელით.
  const sales = useMemo(() => base.filter((d) => inRange(d.contract_date) && isContractSale(d)), [base, from, to]);
  // დაჯავშნილი — დაჯავშნის (ბეს შეთანხმება და შემდეგ) პირველი თარიღით, შექმნის თარიღისგან დამოუკიდებლად.
  // დაჯავშნილი — ჯავშნის თარიღით; Trash-ში მყოფი არ ითვლება (bookedTrash — ქვეხაზისთვის).
  const bookedAll = useMemo(() => base.filter((d) => isSalesPipelineDeal(d) && d.bookedAt !== null && inRange(localDay(d.bookedAt))), [base, from, to]);
  const booked = useMemo(() => bookedAll.filter((d) => !isTrashStage(d.stage_id)), [bookedAll]);
  const bookedTrash = bookedAll.length - booked.length;
  const closeOpen = openCloseDate(to);
  const cancels = useMemo(() => base.filter((d) => isCancelDeal(d) && inRange(d.contract_cancel_date)), [base, from, to]);
  const changes = useMemo(() => base.filter((d) => isChangeDeal(d) && inRange(d.change_date || d.contract_date)), [base, from, to]);
  const allowed = useMemo(() => new Set(visibleTabs.map(([key]) => key)), [profile]);
  useEffect(() => {
    if (visibleTabs.length && !allowed.has(tab as Tab)) go(`/sales/${visibleTabs[0][0]}`);
  }, [tab, profile]);

  // კონტაქტის გარიგებები საკუთარ RPC-ს იძახებს და გაყიდვების საერთო ჩატვირთვას არ ელოდება.
  if (tab === "contact_deals" && allowed.has("contact_deals")) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>გაყიდვები</h1>
            <p className="muted">Bitrix24 · მხოლოდ გაყიდვების მილსადენი · ცოცხალი მონაცემები</p>
          </div>
        </div>
        <SalesTabs value="contact_deals" visible={visibleTabs} />
        <ContactDeals portal={loaded?.settings.bitrix_portal_url || undefined} aliases={loaded?.settings.project_aliases} />
      </>
    );
  }

  // Cold Leads — საკუთარი RPC, სერვერზე გვერდებად; გაყიდვების საერთო ჩატვირთვას არ ელოდება.
  if (tab === "cold_leads" && allowed.has("cold_leads")) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>გაყიდვები</h1>
            <p className="muted">Bitrix24 · მხოლოდ გაყიდვების მილსადენი · ცოცხალი მონაცემები</p>
          </div>
        </div>
        <SalesTabs value="cold_leads" visible={visibleTabs} />
        <ColdLeads portal={loaded?.settings.bitrix_portal_url || undefined} />
      </>
    );
  }

  if (res.error && !loaded) return <Alert kind="err">მონაცემების ჩატვირთვა ვერ მოხერხდა: {res.error}</Alert>;
  if (!loaded || !cal) return <Loading text="მონაცემები იტვირთება…" />;

  const t = (allowed.has(tab as Tab) ? tab : visibleTabs[0]?.[0] ?? "overview") as Tab;
  const anyFilter = project || resp || sources.length > 0 || channel || grp;

  return (
    <SalesContext.Provider value={{ data: loaded, cal, all: scoped, base, deals, sales, booked, bookedTrash, cancels, changes, from, to, openDeal: setDealId }}>
      <div className="page-head">
        <div>
          <h1>გაყიდვები</h1>
          <p className="muted">Bitrix24 · მხოლოდ გაყიდვების მილსადენი · {sales.length} გაყიდვა{closeOpen ? ` (თვე იხურება ${closeOpen.split("-").reverse().join(".")})` : ""} · {cancels.length} გაუქმება · {changes.length} ბინის ცვლილება · {deals.length} ახალი გარიგება</p>
          <DataFreshness fallback={loaded.syncedAt} />
        </div>
        <button className="btn sm" onClick={() => setForce((x) => x + 1)}>განახლება</button>
      </div>

      {visibleTabs.length > 0 && <SalesTabs value={t} visible={visibleTabs} />}

      {t !== "booking" && t !== "contact_deals" && t !== "cold_leads" && <div className="filters" role="search">
        <MonthPicker
          ariaLabel="პერიოდი"
          groups={monthGroups}
          extra={SALES_PERIOD_EXTRAS}
          value={period}
          onChange={(value) => { setPeriod(value); if (value !== "custom") setRange(salesPeriodRange(value)); }}
        />
        {period === "custom" && <>
          <input className="input" type="date" value={from} onChange={(e) => setRange([e.target.value, to])} aria-label="დან" />
          <input className="input" type="date" value={to} onChange={(e) => setRange([from, e.target.value])} aria-label="მდე" />
        </>}
        <Sel label="პროექტი" value={project} set={setProject} options={opts.projects} />
        <Sel label="პასუხისმგებელი" value={resp} set={setResp} options={opts.resp} />
        <SourceMultiSelect options={sourceOptions} value={sources} onChange={setSources} />
        <Sel label="არხი" value={channel} set={setChannel} options={opts.channels} />
        <select className="input" value={grp} onChange={(e) => setGrp(e.target.value as Group | "")} aria-label="ეტაპის ჯგუფი">
          <option value="">ყველა ეტაპი</option>
          {GROUP_ORDER.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
        </select>
        {anyFilter && <button className="btn ghost sm" onClick={() => { setProject(""); setResp(""); setSources([]); setChannel(""); setGrp(""); }}>გასუფთავება ✕</button>}
        <span className="small muted" style={{ marginLeft: "auto" }}>გაყიდვა, გაუქმება და ცვლილება — შესაბამისი თარიღით · ლიდები და ძაბრი — შექმნის თარიღით</span>
      </div>}

      {!visibleTabs.length && <div className="empty">ამ ანგარიშებზე წვდომა არ გაქვთ. სუპერ ადმინს შეუძლია რეპორტის ჩართვა.</div>}
      {t === "overview" && allowed.has("overview") && <Overview />}
      {t === "funnel" && allowed.has("funnel") && <FunnelView />}
      {t === "timing" && allowed.has("timing") && <Timing />}
      {t === "deals" && allowed.has("deals") && <DealsTable />}
      {t === "report" && allowed.has("report") && <ContractsReport />}
      {t === "cancellations" && allowed.has("cancellations") && <CancellationsReport />}
      {t === "changes" && allowed.has("changes") && <ChangesReport />}
      {t === "booking" && allowed.has("booking") && <BookingSlaReport />}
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
