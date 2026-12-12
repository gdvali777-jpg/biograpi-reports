import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth";
import { Kpi, SortState, SortTh, sortRows } from "../../components/ui";
import { api } from "../../lib/api";
import { BookingRow, bookingKpis, buildBookingRows } from "../../lib/bookingSla";
import {
  BOOKED_STAGE_IDS,
  BOOKED_STAGE_LABEL,
  DEFAULT_BOOKING_COMMENT,
  EXIT_TYPE_LABEL,
  SLA_STATUS_LABEL,
  bookingCommentText,
  canExport,
  displayPersonName,
  tbilisiDay,
  type BookingExitType,
  type BookedStageId,
  type SlaStatus,
} from "../../lib/domain";
import { downloadCsv, downloadExcel, fmtDay, fmtNum } from "../../lib/format";
import { useRoute } from "../../router";
import { useSales } from "./common";

const PAGE = 50;

type StatusTab = "active" | "exited";
type SlaFilter = "all" | SlaStatus;
type LegacyFilter = "all" | "legacy" | "current";

function floorApt(floor: string | null, apartment: string | null) {
  const level = floor ? `სართ. ${floor}` : "სართ. —";
  const apt = apartment ? `№ ${apartment}` : "№ —";
  return `${level} / ${apt}`;
}

export function BookingSlaReport() {
  const { all, data, openDeal } = useSales();
  const { profile } = useAuth();
  const [, query] = useRoute();
  const queryKey = query.toString();
  const [status, setStatus] = useState<StatusTab>("active");
  const [project, setProject] = useState("");
  const [stage, setStage] = useState<"" | BookedStageId>("");
  const [sla, setSla] = useState<SlaFilter>(query.get("sla") === "breach" ? "breach" : query.get("sla") === "ok" ? "ok" : "all");
  const [manager, setManager] = useState("");
  const [legacy, setLegacy] = useState<LegacyFilter>("all");
  const [q, setQ] = useState(query.get("deal") ?? "");
  const [focusId, setFocusId] = useState<number | null>(query.get("deal") ? Number(query.get("deal")) : null);
  const [sort, setSort] = useState<SortState>({ key: "daysInBooking", dir: -1 });
  const [page, setPage] = useState(0);
  const [comments, setComments] = useState<Record<number, string | null>>({});

  useEffect(() => {
    const next = new URLSearchParams(queryKey).get("sla");
    if (next === "breach" || next === "ok" || next === "all") setSla(next);
    const deal = new URLSearchParams(queryKey).get("deal");
    if (deal) {
      setQ(deal);
      setStatus("active");
      setFocusId(Number(deal));
      setPage(0);
    }
  }, [queryKey]);

  const rows = useMemo(() => buildBookingRows({ ...data, deals: all }), [data, all]);
  const projects = useMemo(() => [...new Set(rows.map((row) => row.project))].sort((a, b) => a.localeCompare(b, "ka")), [rows]);
  const managers = useMemo(() => [...new Set(rows.map((row) => row.manager))].sort((a, b) => a.localeCompare(b, "ka")), [rows]);

  const scoped = useMemo(() => rows.filter((row) => {
    if (project && row.project !== project) return false;
    if (stage && row.bookedStageId !== stage) return false;
    if (manager && row.manager !== manager) return false;
    if (legacy === "legacy" && !row.legacy) return false;
    if (legacy === "current" && row.legacy) return false;
    return true;
  }), [rows, project, stage, manager, legacy]);

  const kpis = useMemo(() => bookingKpis(scoped), [scoped]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matched = scoped.filter((row) => {
      if (status === "active" ? !row.active : row.active) return false;
      if (sla !== "all" && row.sla !== sla) return false;
      if (!needle) return true;
      const client = displayPersonName(profile, row.clientName);
      return [row.id, row.project, row.floor, row.apartment, client, row.manager, row.stageName, bookingCommentText(storedOf(row, comments))]
        .some((value) => String(value ?? "").toLowerCase().includes(needle));
    });
    return sortRows(matched, sort, (row, key) => {
      if (key === "client") return displayPersonName(profile, row.clientName);
      if (key === "apartment") return row.apartment ?? "";
      if (key === "bookedAt") return row.bookedAt ?? "";
      if (key === "sla") return row.sla === "breach" ? 1 : 0;
      if (key === "legacy") return row.legacy ? 1 : 0;
      if (key === "comment") return bookingCommentText(storedOf(row, comments));
      return (row as unknown as Record<string, unknown>)[key];
    });
  }, [scoped, status, sla, q, sort, profile, comments]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const view = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const allowExport = canExport(profile);
  const sheet = exportRows(filtered, profile, comments);
  const s = (key: string, label: string, right?: boolean) => (
    <SortTh k={key} label={label} sort={sort} setSort={(next) => { setSort(next); setPage(0); }} right={right} />
  );

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card">
        <div className="row">
          <div>
            <h3 style={{ margin: 0 }}>ყოველდღიური ჯავშანი და 7-დღიანი SLA</h3>
            <div className="sub" style={{ margin: "4px 0 0" }}>მხოლოდ გაყიდვების მილსადენი. კალენდარული დღეები, თბილისის დრო. 7 დღე ჯერ კიდევ OK-ია, მე-8 დღე დარღვევაა.</div>
          </div>
          <span className="spacer" />
          <div className="seg" role="tablist" aria-label="ჯავშნის მდგომარეობა">
            <button className={status === "active" ? "on" : ""} onClick={() => { setStatus("active"); setPage(0); }}>აქტიური</button>
            <button className={status === "exited" ? "on" : ""} onClick={() => { setStatus("exited"); setPage(0); }}>გასული</button>
          </div>
        </div>
        <p className="small muted" style={{ margin: "10px 0 0" }}>ბეს შეთანხმება · ბინის დაჯავშნა · ხელშეკრულების გაფორმება. ზედა პერიოდის ფილტრი ამ რეპორტზე არ მოქმედებს.</p>
      </div>

      <div className="grid g5">
        <Kpi tone="accent" label="აქტიური ჯავშანი" value={fmtNum(kpis.active)} foot="სამივე დაჯავშნილი ეტაპი" />
        <Kpi tone="dark" label="SLA დარღვევა" value={fmtNum(kpis.breach)} foot="> 7 დღე, ჯერ კიდევ ჯავშანში" />
        <Kpi label="SLA-ში" value={fmtNum(kpis.ok)} foot="≤ 7 დღე" />
        <Kpi label="მედიანა შემდეგ ეტაპამდე" value={kpis.medianNext === null ? "—" : fmtNum(kpis.medianNext, 1)} foot="გასული ჯავშნები, დღე" />
        <Kpi label="2025 წლის ჩარჩენილი" value={fmtNum(kpis.legacy)} foot="ძველი ჯავშანი, ჯერ აქტიური" />
      </div>

      <div className="filters" role="search">
        <select className="input" aria-label="პროექტი" value={project} onChange={(e) => { setProject(e.target.value); setPage(0); }}>
          <option value="">პროექტი: ყველა</option>
          {projects.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select className="input" aria-label="ეტაპი" value={stage} onChange={(e) => { setStage(e.target.value as BookedStageId | ""); setPage(0); }}>
          <option value="">ეტაპი: სამივე</option>
          {BOOKED_STAGE_IDS.map((id) => <option key={id} value={id}>{BOOKED_STAGE_LABEL[id]}</option>)}
        </select>
        <select className="input" aria-label="SLA სტატუსი" value={sla} onChange={(e) => { setSla(e.target.value as SlaFilter); setPage(0); }}>
          <option value="all">SLA: ყველა</option>
          <option value="ok">OK</option>
          <option value="breach">დარღვევა &gt;7 დღე</option>
        </select>
        <select className="input" aria-label="მენეჯერი" value={manager} onChange={(e) => { setManager(e.target.value); setPage(0); }}>
          <option value="">მენეჯერი: ყველა</option>
          {managers.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select className="input" aria-label="ძველი ჯავშანი" value={legacy} onChange={(e) => { setLegacy(e.target.value as LegacyFilter); setPage(0); }}>
          <option value="all">ძველი ჯავშანი: ყველა</option>
          <option value="legacy">მხოლოდ 2025-მდე ჩარჩენილი</option>
          <option value="current">ძველის გარეშე</option>
        </select>
        <input className="input grow" placeholder="ძებნა: ნომერი, ბინა, კლიენტი, მენეჯერი…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="ძებნა" />
        {allowExport && <>
          <button className="btn sm" onClick={() => downloadCsv("javshnis-sla.csv", sheet)}>CSV</button>
          <button className="btn sm" onClick={() => downloadExcel("javshnis-sla.xls", sheet, "Booking SLA")}>Excel</button>
        </>}
      </div>

      <div className="card">
        <div className="table-wrap" style={{ maxHeight: "70vh" }}>
          <table className="t booking-table">
            <thead>
              <tr>
                {s("id", "Deal ID")}
                {s("project", "პროექტი")}
                {s("apartment", "სართული / ბინა")}
                {s("client", "კლიენტი")}
                {s("manager", "მენეჯერი")}
                {s("stageName", "ეტაპი")}
                {s("bookedAt", "ჯავშნის თარიღი")}
                {s("daysInBooking", "ჯავშნის დღეები", true)}
                {s("sla", "SLA სტატუსი")}
                {s("reservationDeadline", "რეზერვაციის ვადა")}
                {s("nextStageDays", "შემდეგ ეტაპზე გადასვლის დრო", true)}
                {s("exitType", "გასვლის ტიპი")}
                {s("legacy", "ძველი ჯავშანი")}
                {s("comment", "კომენტარი")}
              </tr>
            </thead>
            <tbody>
              {view.map((row) => (
                <tr key={row.id} className={`click ${focusId === row.id ? "focus-row" : ""}`} onClick={() => openDeal(row.id)}>
                  <td className="num">{row.id}</td>
                  <td>{row.project}</td>
                  <td>{floorApt(row.floor, row.apartment)}</td>
                  <td>{displayPersonName(profile, row.clientName)}</td>
                  <td>{row.manager}</td>
                  <td>{row.stageName}</td>
                  <td className="num">{fmtDay(row.bookedAt ? tbilisiDay(row.bookedAt) : null)}</td>
                  <td className="num r">{row.daysInBooking ?? "—"}</td>
                  <td>{row.sla ? <span className={`pill ${row.sla === "ok" ? "ok" : "bad"}`}>{SLA_STATUS_LABEL[row.sla]}</span> : "—"}</td>
                  <td className="num">{fmtDay(row.reservationDeadline)}</td>
                  <td className="num r">{row.nextStageDays ?? "—"}</td>
                  <td>{row.exitType ? <span className={`pill ${exitTone(row.exitType)}`} title={row.exitType}>{EXIT_TYPE_LABEL[row.exitType]}</span> : "—"}</td>
                  <td>{row.legacy ? <span className="pill warn">ძველი ჯავშანი</span> : "—"}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <CommentCell
                      dealId={row.id}
                      stored={storedOf(row, comments)}
                      onSaved={(id, value) => setComments((prev) => ({ ...prev, [id]: value }))}
                    />
                  </td>
                </tr>
              ))}
              {!view.length && <tr><td colSpan={14} className="empty">შერჩეულ ჭრილში ჯავშანი არ არის</td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
            <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ წინა</button>
            <span className="small muted">{page + 1} / {pages}</span>
            <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>შემდეგი ›</button>
          </div>
        )}
      </div>
    </div>
  );
}

function exitTone(type: BookingExitType) {
  if (type === "contracted") return "ok";
  if (type === "lost") return "bad";
  if (type === "back") return "warn";
  return "off";
}

function storedOf(row: BookingRow, comments: Record<number, string | null>) {
  return Object.prototype.hasOwnProperty.call(comments, row.id) ? comments[row.id] : row.commentStored;
}

function exportRows(rows: BookingRow[], profile: ReturnType<typeof useAuth>["profile"], comments: Record<number, string | null>) {
  const header = ["Deal ID", "პროექტი", "სართული / ბინა", "კლიენტი", "მენეჯერი", "ეტაპი", "ჯავშნის თარიღი", "ჯავშნის დღეები", "SLA სტატუსი", "რეზერვაციის ვადა", "შემდეგ ეტაპზე გადასვლის დრო", "exit_type", "ძველი ჯავშანი", "კომენტარი"];
  return [
    header,
    ...rows.map((row) => [
      row.id,
      row.project,
      floorApt(row.floor, row.apartment),
      displayPersonName(profile, row.clientName),
      row.manager,
      row.stageName,
      row.bookedAt ? tbilisiDay(row.bookedAt) : "",
      row.daysInBooking,
      row.sla ? SLA_STATUS_LABEL[row.sla] : "",
      row.reservationDeadline ?? "",
      row.nextStageDays,
      row.exitType ?? "",
      row.legacy ? "ძველი ჯავშანი" : "",
      bookingCommentText(storedOf(row, comments)),
    ]),
  ];
}

function CommentCell({ dealId, stored, onSaved }: { dealId: number; stored: string | null; onSaved: (id: number, value: string | null) => void }) {
  const shown = bookingCommentText(stored);
  const [value, setValue] = useState(shown);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setValue(shown), [shown, dealId]);

  async function save() {
    const next = value.trim();
    const normalized = !next || next === DEFAULT_BOOKING_COMMENT ? "" : next;
    if (normalized === (stored ?? "").trim()) return;
    setBusy(true);
    setError("");
    try {
      await api.setBookingComment(dealId, normalized);
      onSaved(dealId, normalized || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "შენახვა ვერ მოხერხდა");
    } finally {
      setBusy(false);
    }
  }

  return (
    <label className="comment-cell">
      <input
        className="input"
        aria-label={`კომენტარი ${dealId}`}
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur(); } }}
        onBlur={() => void save()}
      />
      {error && <span className="small" style={{ color: "var(--crit)" }}>{error}</span>}
    </label>
  );
}
