import { useMemo, useState } from "react";
import { useAuth } from "../../auth";
import { api } from "../../lib/api";
import { canExport } from "../../lib/domain";
import { downloadCsv, fmtDate, fmtMoney, fmtNum, fmtPct } from "../../lib/format";
import { salesPeriodRange } from "../../lib/salesRange";
import { Alert, Loading, useAsync } from "../../components/ui";
import {
  EMPTY_FLAGGED,
  EMPTY_PERIOD,
  FLAG_HINT,
  FLAG_LABEL,
  NO_FILTERS,
  SUBTITLE,
  activeFilterCount,
  bitrixDealUrl,
  capNotice,
  contactDealsCsv,
  contactKpis,
  contactLabel,
  dealChannelLabel,
  dealSourceLabel,
  fallbackNote,
  filterContacts,
  filterOptions,
  isPeriodTrigger,
  periodLastTriggerAt,
  projectOf,
  stageDateText,
  stagePillClass,
  triggerStageNames,
  unitText,
  type ContactDeal,
  type ContactFilters,
  type ContactRow,
} from "../../lib/contactDeals";

type Props = { portal?: string; aliases?: Record<string, string> };

/** RP-42 „კონტაქტის გარიგებები“ — გაყიდვების მე-9 ჩანართი. ცოცხალი ანგარიში, საკუთარი ფილტრებით. */
export function ContactDeals({ portal = "https://crm.biograpi.ge", aliases = {} }: Props) {
  const { profile } = useAuth();
  const [period, setPeriod] = useState("month");
  const [[from, to], setRange] = useState<[string, string]>(() => salesPeriodRange("month"));
  const [filters, setFilters] = useState<ContactFilters>(NO_FILTERS);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [showFilters, setShowFilters] = useState(false);
  const res = useAsync(async () => ({ report: await api.contactDealsReport(from, to), from, to }), [from, to]);
  const report = res.data && res.data.from === from && res.data.to === to ? res.data.report : undefined;
  const pii = report?.meta.can_view_pii === true;
  const exportAllowed = canExport(profile);

  const options = useMemo(() => report ? filterOptions(report.contacts, report.meta, aliases, from, to) : { projects: [], managers: [], stages: [] }, [report, aliases, from, to]);
  // KPI = ყველა ფილტრი გარდა „მხოლოდ შესამოწმებელი“-სა, რომ პროცენტი არ გაქრეს ჩიპის ჩართვისას.
  const base = useMemo(() => report ? filterContacts(report.contacts, filters, { from, to, aliases, applyFlag: false }) : [], [report, filters, from, to, aliases]);
  const listed = useMemo(() => filters.flaggedOnly ? base.filter((c) => c.flagged) : base, [base, filters.flaggedOnly]);
  const kpis = useMemo(() => contactKpis(base), [base]);
  const filterCount = activeFilterCount(filters, period !== "month");
  const allOpen = listed.length > 0 && listed.every((c) => open.has(c.contact_id));

  const set = (patch: Partial<ContactFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const toggle = (id: number) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setOpen(allOpen ? new Set() : new Set(listed.map((c) => c.contact_id)));
  const exportCsv = () => downloadCsv("contact-deals-" + (from || "all") + "_" + (to || "all") + ".csv", contactDealsCsv(listed, pii, aliases, { from, to }));

  // შენიშვნა ითვლის მხოლოდ ფანჯარაში მოხვედრილ fallback-ტრიგერებს. meta.fallback_trigger_deals კონტაქტის ყველა ტრიგერს ითვლის.
  const fallbackCount = report ? report.contacts.reduce((n, c) => n + c.deals.filter((d) => isPeriodTrigger(d, from, to) && d.stage_at_is_fallback).length, 0) : 0;
  const fallback = report ? fallbackNote(fallbackCount) : null;
  const cap = report ? capNotice(report.meta) : null;

  return (
    <section className="cd stack" aria-label="კონტაქტის გარიგებები">
      <div className="cd-head">
        <div className="cd-title">
          <h2>კონტაქტის გარიგებები</h2>
          <p className="muted small">{SUBTITLE}</p>
        </div>
        <div className="cd-actions">
          <button type="button" className="btn sm cd-filter-btn" aria-expanded={showFilters} aria-controls="cd-filters" onClick={() => setShowFilters((x) => !x)}>
            ფილტრები ({filterCount})
          </button>
          {exportAllowed && report && <button type="button" className="btn sm" onClick={exportCsv} disabled={!listed.length}>CSV ექსპორტი</button>}
        </div>
      </div>

      <div id="cd-filters" className={"filters cd-filters" + (showFilters ? " open" : "")} role="search">
        <select className="input" aria-label="პერიოდი" value={period} onChange={(e) => { setPeriod(e.target.value); if (e.target.value !== "custom") setRange(salesPeriodRange(e.target.value)); }}>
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
        <select className="input" aria-label="პროექტი" value={filters.project} onChange={(e) => set({ project: e.target.value })}>
          <option value="">პროექტი: ყველა</option>
          {options.projects.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="input" aria-label="მენეჯერი" value={filters.manager} onChange={(e) => set({ manager: e.target.value })}>
          <option value="">მენეჯერი: ყველა</option>
          {options.managers.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select className="input" aria-label="ტრიგერ-ეტაპი" value={filters.stage} onChange={(e) => set({ stage: e.target.value })}>
          <option value="">ტრიგერ-ეტაპი: ყველა</option>
          {options.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" className={"chip cd-chip" + (filters.flaggedOnly ? " on" : "")} aria-pressed={filters.flaggedOnly} onClick={() => set({ flaggedOnly: !filters.flaggedOnly })}>
          მხოლოდ შესამოწმებელი
        </button>
        {filterCount > 0 && <button type="button" className="btn ghost sm" onClick={() => { setFilters(NO_FILTERS); setPeriod("month"); setRange(salesPeriodRange("month")); }}>გასუფთავება ✕</button>}
      </div>

      {res.error && !res.loading ? (
        <Alert kind="err">
          <div className="cd-error">
            <span>ანგარიშის ჩატვირთვა ვერ მოხერხდა: {res.error}</span>
            <button type="button" className="btn sm" onClick={res.reload}>თავიდან ცდა</button>
          </div>
        </Alert>
      ) : !report ? (
        <Loading text="კონტაქტები იტვირთება…" />
      ) : (
        <>
          {cap && <Alert kind="info">{cap}</Alert>}
          <div className="cd-kpis">
            <div className="kpi cd-kpi">
              <div className="label">ტრიგერ-კონტაქტები</div>
              <div className="value num">{fmtNum(kpis.contacts)}</div>
              <div className="foot">კონტაქტი, რომლის გარიგება პერიოდში ტრიგერ-ეტაპზე გადავიდა</div>
            </div>
            <div className="kpi cd-kpi">
              <div className="label">ფაქტობრივად გაფორმებული</div>
              <div className="value num">{fmtNum(kpis.contracted)} <span className="cd-pct">{fmtPct(kpis.contractedPct)}</span></div>
              <div className="foot">აქვს ხელშეკრულების ეტაპზე მყოფი გარიგება</div>
            </div>
            <button type="button" className={"kpi cd-kpi cd-kpi-flag" + (filters.flaggedOnly ? " on" : "")} aria-pressed={filters.flaggedOnly} onClick={() => set({ flaggedOnly: !filters.flaggedOnly })}>
              <span className="label"><span aria-hidden="true">⚠</span> {FLAG_LABEL}</span>
              <span className="value num">{fmtNum(kpis.flagged)} <span className="cd-pct">{fmtPct(kpis.flaggedPct)}</span></span>
              <span className="foot">{FLAG_HINT} · დააჭირეთ გასაფილტრად</span>
            </button>
          </div>
          {fallback && <p className="small muted cd-note">{fallback}</p>}

          {!listed.length ? (
            <div className="card empty cd-empty">{filters.flaggedOnly && base.length ? EMPTY_FLAGGED : EMPTY_PERIOD}</div>
          ) : (
            <>
              <div className="cd-listbar">
                <span className="small muted">{fmtNum(listed.length)} კონტაქტი</span>
                <button type="button" className="btn sm" onClick={toggleAll}>{allOpen ? "ყველას აკეცვა" : "ყველას გაშლა"}</button>
              </div>

              <div className="card cd-desktop">
                <table className="t cd-table">
                  <thead>
                    <tr>
                      <th className="cd-chev-col"><span className="sr-only">გაშლა</span></th>
                      <th>კონტაქტი</th>
                      <th className="r">გარიგება</th>
                      <th>ტრიგერ-ეტაპი</th>
                      <th>სტატუსი</th>
                      <th>ბოლო ტრიგერი</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listed.map((c) => <DesktopRow key={c.contact_id} c={c} pii={pii} isOpen={open.has(c.contact_id)} onToggle={() => toggle(c.contact_id)} portal={portal} aliases={aliases} from={from} to={to} />)}
                  </tbody>
                </table>
              </div>

              <div className="cd-mobile">
                {listed.map((c) => <MobileCard key={c.contact_id} c={c} pii={pii} isOpen={open.has(c.contact_id)} onToggle={() => toggle(c.contact_id)} portal={portal} aliases={aliases} from={from} to={to} />)}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

export function FlagPill() {
  return (
    <span className="cd-flag" title={FLAG_HINT}>
      <span aria-hidden="true">⚠</span> {FLAG_LABEL}
      <span className="sr-only">: {FLAG_HINT}</span>
    </span>
  );
}

function TriggerTag() {
  return <span className="cd-trigger-tag">ტრიგერი</span>;
}

type RowProps = { c: ContactRow; pii: boolean; isOpen: boolean; onToggle: () => void; portal: string; aliases: Record<string, string>; from: string; to: string };

function DesktopRow({ c, pii, isOpen, onToggle, portal, aliases, from, to }: RowProps) {
  const panelId = "cd-row-" + c.contact_id;
  const label = contactLabel(c, pii);
  return (
    <>
      <tr className={"cd-row" + (isOpen ? " open" : "")}>
        <td className="cd-chev-col">
          <button type="button" className="cd-chev" aria-expanded={isOpen} aria-controls={panelId} aria-label={(isOpen ? "აკეცვა: " : "გაშლა: ") + label} onClick={onToggle}>
            <span aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
          </button>
        </td>
        <td><b>{label}</b></td>
        <td className="r num">{c.deal_count}</td>
        <td>{triggerStageNames(c, from, to).map((n) => <span key={n} className="pill g-other cd-badge">{n}</span>)}</td>
        <td>{c.flagged ? <FlagPill /> : c.has_contracted ? <span className="pill g-contracted">გაფორმებული</span> : <span className="muted">—</span>}</td>
        <td className="num">{fmtDate(periodLastTriggerAt(c, from, to))}</td>
      </tr>
      <tr id={panelId} className="cd-inner-row" hidden={!isOpen}>
        <td colSpan={6}>
          {isOpen && (
            <div className="cd-inner">
              <table className="t cd-inner-table">
                <thead>
                  <tr>
                    <th>ეტაპი</th>
                    <th>პროექტი</th>
                    <th>ბლოკი / სართული / №</th>
                    <th className="r">ფასი (USD)</th>
                    <th>მენეჯერი</th>
                    <th>წყარო</th>
                    <th>რა არხით გაიგო ინფორმაცია</th>
                    <th>ეტაპის თარიღი</th>
                    <th>Bitrix</th>
                  </tr>
                </thead>
                <tbody>
                  {c.deals.map((d) => {
                    const periodTrigger = isPeriodTrigger(d, from, to);
                    return (
                      <tr key={d.deal_id} className={periodTrigger ? "cd-trigger" : undefined}>
                        <td><span className={"pill " + stagePillClass(d.stage_id)}>{d.stage_name}</span> {periodTrigger && <TriggerTag />}</td>
                        <td>{projectOf(d, aliases)}</td>
                        <td>{unitText(d)}</td>
                        <td className="r num">{fmtMoney(d.price_usd, "USD")}</td>
                        <td>{d.manager ?? "—"}</td>
                        <td>{dealSourceLabel(d)}</td>
                        <td>{dealChannelLabel(d)}</td>
                        <td className="num">{stageDateText(d)}</td>
                        <td><BitrixLink portal={portal} id={d.deal_id} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </td>
      </tr>
    </>
  );
}

function MobileCard({ c, pii, isOpen, onToggle, portal, aliases, from, to }: RowProps) {
  const panelId = "cd-card-" + c.contact_id;
  return (
    <article className={"cd-card" + (c.flagged ? " flagged" : "")}>
      <button type="button" className="cd-card-head" aria-expanded={isOpen} aria-controls={panelId} onClick={onToggle}>
        <span className="cd-card-name">{contactLabel(c, pii)}</span>
        {c.flagged && <FlagPill />}
        <span className="cd-card-count small muted">{c.deal_count} გარიგება</span>
        <span className="cd-card-chev" aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
      </button>
      <div id={panelId} className="cd-card-body" hidden={!isOpen}>
        {isOpen && (
          <>
            {c.flagged && <p className="small cd-flag-sub">{FLAG_HINT}</p>}
            {c.deals.map((d) => <MiniCard key={d.deal_id} d={d} portal={portal} aliases={aliases} periodTrigger={isPeriodTrigger(d, from, to)} />)}
          </>
        )}
      </div>
    </article>
  );
}

function MiniCard({ d, portal, aliases, periodTrigger }: { d: ContactDeal; portal: string; aliases: Record<string, string>; periodTrigger: boolean }) {
  return (
    <div className={"cd-mini" + (periodTrigger ? " cd-trigger" : "")}>
      <div className="cd-mini-top">
        <span className={"pill " + stagePillClass(d.stage_id)}>{d.stage_name}</span>
        {periodTrigger && <TriggerTag />}
      </div>
      <div className="cd-mini-line">{projectOf(d, aliases)} · {unitText(d)}</div>
      <div className="cd-mini-line"><b className="num">{fmtMoney(d.price_usd, "USD")}</b> · {d.manager ?? "—"}</div>
      <div className="cd-mini-line small">წყარო: {dealSourceLabel(d)} · არხი: {dealChannelLabel(d)}</div>
      <div className="cd-mini-line small muted">ეტაპის თარიღი: <span className="num">{stageDateText(d)}</span></div>
      <BitrixLink portal={portal} id={d.deal_id} mobile />
    </div>
  );
}

function BitrixLink({ portal, id, mobile }: { portal: string; id: number; mobile?: boolean }) {
  return (
    <a className={"cd-bitrix" + (mobile ? " mobile" : "")} href={bitrixDealUrl(portal, id)} target="_blank" rel="noopener noreferrer">
      Bitrix-ში გახსნა ↗
    </a>
  );
}
