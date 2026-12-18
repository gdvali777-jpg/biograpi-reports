import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth";
import { Kpi, Loading } from "../../components/ui";
import { api } from "../../lib/api";
import { canExport, canManageUsers } from "../../lib/domain";
import { count, dateKa } from "../../lib/financePayments";
import { downloadCsv } from "../../lib/format";
import {
  PC_FIELDS, PC_FIELD_LABEL, PC_TOLERANCE, bitrixProductUrl, parsePriceCheck, priceCheckSummary, siteApartmentUrl,
  type Cell, type PcRow,
} from "../../lib/priceCheck";

const KIND_LABEL = { both: "", site_only: "მხოლოდ საიტზე", bitrix_only: "მხოლოდ Bitrix-ში" } as const;
const stamp = (iso: string | null | undefined) => (iso ? `${dateKa(iso.slice(0, 10))} ${new Date(iso).toLocaleTimeString("ka-GE", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tbilisi" })}` : "—");

function CellView({ c }: { c: Cell }) {
  if (c.verdict === "NA") return <span className="muted">—</span>;
  const ok = c.verdict === "OK";
  return (
    <div style={{ lineHeight: 1.25 }}>
      <span className={`pill ${ok ? "ok" : "bad"}`}>{c.verdict}</span>
      {ok ? <div className="small num">{c.site ?? c.bitrix}</div> : (
        <div className="small num">
          <div title="biograpi.ge">საიტი: <b>{c.site ?? "—"}</b></div>
          <div title="Bitrix24">Bitrix: <b>{c.bitrix ?? "—"}</b></div>
        </div>
      )}
    </div>
  );
}

export function PriceCheckReport() {
  const { profile } = useAuth();
  const [state, setState] = useState<{ loading: boolean; rows?: PcRow[]; synced?: { bitrix: string | null; site: string | null } | null; error?: string }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  const [project, setProject] = useState("all");
  const [onlyDiff, setOnlyDiff] = useState(true);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    api.financePriceCheck()
      .then((p) => { if (alive) setState({ loading: false, rows: parsePriceCheck(p), synced: p.synced_at }); })
      .catch((e: unknown) => { if (alive) setState({ loading: false, error: e instanceof Error ? e.message : String(e) }); });
    return () => { alive = false; };
  }, [attempt]);

  const all = state.rows ?? [];
  const projects = useMemo(() => [...new Set(all.map((r) => r.project))].sort(), [all]);
  const scoped = useMemo(() => (project === "all" ? all : all.filter((r) => r.project === project)), [all, project]);
  const sum = useMemo(() => priceCheckSummary(scoped), [scoped]);
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return scoped.filter((r) => (!onlyDiff || r.diffs > 0) && (!term || r.aptNo.toLowerCase().includes(term) || (r.layout ?? "").toLowerCase().includes(term)));
  }, [scoped, onlyDiff, q]);

  const refresh = async () => {
    setBusy("მიმდინარეობს განახლება…");
    try {
      const res = await api.sync("prices");
      if (res && typeof res === "object" && "error" in res && (res as { error?: string }).error) throw new Error(String((res as { error?: string }).error));
      setBusy(null);
      setAttempt((x) => x + 1);
    } catch (e) {
      setBusy(`განახლება ვერ მოხერხდა: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const csv = () => downloadCsv(`price-check-${new Date().toISOString().slice(0, 10)}.csv`, [
    ["პროექტი", "ბინა", "ტიპი", "საიტის ID", "Bitrix ID", "შენიშვნა", ...PC_FIELDS.flatMap((f) => [`${PC_FIELD_LABEL[f]} — საიტი`, `${PC_FIELD_LABEL[f]} — Bitrix`, PC_FIELD_LABEL[f]])],
    ...shown.map((r) => [r.project, r.aptNo, r.layout ?? "", r.siteId ?? "", r.bitrixId ?? "", KIND_LABEL[r.kind],
      ...PC_FIELDS.flatMap((f) => [r.cells[f].site ?? "", r.cells[f].bitrix ?? "", r.cells[f].verdict === "NA" ? "" : r.cells[f].verdict])]),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ფასების გადამოწმება</h1>
          <p className="muted">
            biograpi.ge ↔ Bitrix24 · თავისუფალი ბინები · საიტი {stamp(state.synced?.site)} · Bitrix {stamp(state.synced?.bitrix)} · ახლდება ყოველდღე 22:00-ზე
          </p>
        </div>
        <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <select className="input" value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="all">ყველა პროექტი</option>
            {projects.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <input className="input" placeholder="ბინის № / ტიპი" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 150 }} />
          <label className="small" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> მხოლოდ DIFF
          </label>
          {canExport(profile) && shown.length > 0 && <button className="btn sm" onClick={csv}>CSV</button>}
          {canManageUsers(profile) && <button className="btn sm" disabled={busy === "მიმდინარეობს განახლება…"} onClick={refresh}>ახლავე განახლება</button>}
        </div>
      </div>
      {busy && <div className="empty small">{busy}</div>}

      {state.loading && <Loading />}
      {state.error && (
        <div className="empty">მონაცემი ვერ ჩაიტვირთა: {state.error} <button className="btn sm" onClick={() => setAttempt((x) => x + 1)}>თავიდან ცდა</button></div>
      )}
      {!state.loading && !state.error && !all.length && <div className="empty">მონაცემი ჯერ არ არის — სინქრონიზაციის შემდეგ გამოჩნდება.</div>}

      {!state.loading && all.length > 0 && (
        <div className="stack">
          <div className="grid g4">
            <Kpi tone="accent" label="შედარებული ბინა" value={count(sum.apartments)} foot="თავისუფალი საიტზე ან Bitrix-ში" />
            <Kpi label="DIFF-ით" value={count(sum.withDiff)} foot={`${sum.apartments ? ((sum.withDiff / sum.apartments) * 100).toFixed(1) : "0"}% · ერთი ველი მაინც განსხვავდება`} />
            <Kpi label="მხოლოდ საიტზე" value={count(sum.siteOnly)} foot="Bitrix-ში ასეთი ბინა ვერ მოიძებნა" />
            <Kpi label="მხოლოდ Bitrix-ში" value={count(sum.bitrixOnly)} foot="საიტზე ასეთი ბინა ვერ მოიძებნა" />
          </div>

          <div className="card table-wrap">
            <table className="t">
              <thead><tr><th>ველი</th>{PC_FIELDS.map((f) => <th key={f} className="r">{PC_FIELD_LABEL[f]}</th>)}</tr></thead>
              <tbody>
                <tr><td><span className="pill ok">OK</span></td>{PC_FIELDS.map((f) => <td key={f} className="r num">{count(sum.byField[f].ok)}</td>)}</tr>
                <tr><td><span className="pill bad">DIFF</span></td>{PC_FIELDS.map((f) => <td key={f} className="r num" style={{ fontWeight: sum.byField[f].diff ? 700 : 400 }}>{count(sum.byField[f].diff)}</td>)}</tr>
              </tbody>
            </table>
          </div>

          {project === "all" && (
            <div className="card table-wrap">
              <table className="t">
                <thead><tr><th>პროექტი</th><th className="r">შედარებული</th><th className="r">DIFF-ით</th><th className="r">DIFF ველები</th></tr></thead>
                <tbody>
                  {sum.byProject.map((p) => (
                    <tr key={p.project} style={{ cursor: "pointer" }} onClick={() => setProject(p.project)}>
                      <td style={{ fontWeight: 700 }}>{p.project}</td>
                      <td className="r num">{count(p.apartments)}</td>
                      <td className="r num">{p.withDiff ? <span className="pill bad">{count(p.withDiff)}</span> : <span className="pill ok">0</span>}</td>
                      <td className="r num">{count(p.diffs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2>ბინები {onlyDiff ? "DIFF-ით" : ""} · {count(shown.length)}</h2>
          {!shown.length ? <div className="empty">{onlyDiff ? "განსხვავება არ არის — ყველა ველი OK." : "ბინა ვერ მოიძებნა."}</div> : (
            <div className="card table-wrap">
              <table className="t">
                <thead>
                  <tr><th>პროექტი</th><th>ბინა</th>{PC_FIELDS.map((f) => <th key={f}>{PC_FIELD_LABEL[f]}</th>)}</tr>
                </thead>
                <tbody>
                  {shown.slice(0, 600).map((r) => (
                    <tr key={r.key}>
                      <td style={{ fontWeight: 700 }}>{r.project}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <div style={{ fontWeight: 700 }}>№ {r.aptNo}</div>
                        {r.layout && <div className="small muted">{r.layout}</div>}
                        <div className="small">
                          {r.pagePath && <a href={siteApartmentUrl(r.pagePath)} target="_blank" rel="noreferrer">საიტი</a>}
                          {r.pagePath && r.bitrixId !== null && " · "}
                          {r.bitrixId !== null && <a href={bitrixProductUrl(r.bitrixId)} target="_blank" rel="noreferrer">Bitrix #{r.bitrixId}</a>}
                        </div>
                        {r.kind !== "both" && <span className="pill warn">{KIND_LABEL[r.kind]}</span>}
                      </td>
                      {PC_FIELDS.map((f) => <td key={f}><CellView c={r.cells[f]} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length > 600 && <div className="small muted" style={{ padding: 8 }}>ნაჩვენებია პირველი 600 — გაფილტრე პროექტით ან ჩართე „მხოლოდ DIFF“. CSV-ში ყველა ბინაა.</div>}
            </div>
          )}

          <details className="card">
            <summary><h3 style={{ display: "inline" }}>წესები</h3></summary>
            <ol>
              <li>საიტი: biograpi.ge-ის საჯარო ბინების სია (ბინები და პენთჰაუსები; პარკინგი და კომერციული არა). Bitrix: პროდუქტების კატალოგი. ორივე მხოლოდ იკითხება, არაფერი იცვლება.</li>
              <li>რეპორტში: ბინა, რომელიც თავისუფალია საიტზე ან Bitrix-ში. თუ ერთ მხარეს თავისუფალია, მეორეზე — არა, „სტატუსი“ DIFF-ია.</li>
              <li>დაწყვილება: იგივე პროექტი და ბინის ნომერი; რამდენიმე პროდუქტიდან ჯერ ბინა (არა პარკინგი), მერე იგივე ბლოკი, მერე იგივე სართული. „მხოლოდ საიტზე / Bitrix-ში“ — წყვილი ვერ მოიძებნა.</li>
              <li>ფასი — Bitrix-ის „ფასი“; 1 მ² ფასი — „კვ/მ ღირებულება“; ფართი — „საერთო ფართი“ (საიტზე ფართი ტერასიანად). ცდომილება: ფასი ±{PC_TOLERANCE.price} $, 1 მ² ±{PC_TOLERANCE.ppm} $, ფართი ±{PC_TOLERANCE.area} მ².</li>
              <li>ბლოკი: ერთბლოკიან პროექტში (საკენი, მოზაიკა) Bitrix-ში ცარიელი ბლოკი OK-ია.</li>
              <li>საძინებლები: საიტზე ტიპი (სტუდიო = 0); Bitrix-ში „საძინებლების რაოდენობა“, თუ ცარიელია — „ოთახების რაოდენობა“ − 1 (ლიბრეტოში ეს ველი საძინებლებს ნიშნავს). „—“ — ორივე მხარეს ცარიელია, არ ითვლება.</li>
            </ol>
          </details>
        </div>
      )}
    </>
  );
}
