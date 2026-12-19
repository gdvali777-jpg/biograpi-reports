import { useMemo, useState } from "react";
import { useAuth } from "../../auth";
import { Alert, Kpi, Loading, useAsync } from "../../components/ui";
import { api } from "../../lib/api";
import {
  APT_FIELDS, APT_FIELD_LABEL, APT_KIND_LABEL, APT_PROJECT_LABEL, EMPTY_APT_FILTERS, aptProjectLabel, aptRowsForExport, filterAptRows,
  type AptField, type AptFilters, type AptKind, type AptRow,
} from "../../lib/apartmentCheck";
import { canExport } from "../../lib/domain";
import { downloadCsv, downloadExcel, fmtDateTime, fmtNum } from "../../lib/format";

const KIND_TONE: Record<AptKind, string> = { diff: "var(--crit)", only_site: "var(--warn)", only_bx: "var(--warn)", nfs: "var(--text-2)" };
const PAGE = 200;

/** IT & CRM → „ბინები: Bitrix24 ↔ საიტი“: სხვაობიანი ბინები დღევანდელი მდგომარეობით (პერიოდი არ აქვს). */
export function ApartmentCheckReport() {
  const { profile } = useAuth();
  const res = useAsync(() => api.apartmentCheck(), []);
  const [f, setF] = useState<AptFilters>(EMPTY_APT_FILTERS);
  const [limit, setLimit] = useState(PAGE);
  const p = res.data;
  const rows = useMemo(() => (p ? filterAptRows(p.rows, f) : []), [p, f]);
  const projects = useMemo(() => [...new Set((p?.rows ?? []).map((r) => r.project))].sort(), [p]);
  const set = <K extends keyof AptFilters>(k: K, v: AptFilters[K]) => { setF((x) => ({ ...x, [k]: v })); setLimit(PAGE); };
  const any = Object.values(f).some(Boolean);
  const name = `bitrix-site-apartments-${new Date().toISOString().slice(0, 10)}`;
  const t = p?.totals;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ბინები: Bitrix24 ↔ საიტი</h1>
          <p className="muted">
            რომელ ბინას აქვს Bitrix24-ის კატალოგსა და biograpi.ge-ზე განსხვავებული ფასი, სტატუსი, ფართი ან სხვა მონაცემი. ორივე წყარო მხოლოდ იკითხება,
            დღეში ერთხელ (22:00){p?.synced_at ? ` · ბოლოს წაკითხულია ${fmtDateTime(p.synced_at)}` : ""}. ფართები: ბინა და პენტჰაუსი; პარკინგი და კომერციული არ შედის.
          </p>
        </div>
      </div>

      {p?.error && <Alert kind="err">ბოლო წაკითხვა შეწყდა: {p.error}. რეპორტი წინა წაკითხვის მონაცემს აჩვენებს.</Alert>}

      {res.error && !res.loading ? (
        <Alert kind="err">რეპორტის ჩატვირთვა ვერ მოხერხდა: {res.error} <button type="button" className="btn sm" onClick={res.reload}>თავიდან ცდა</button></Alert>
      ) : !p || !t ? (
        <Loading text="რეპორტი იტვირთება…" />
      ) : !t.site && !t.bitrix ? (
        <div className="empty">მონაცემი ჯერ არ არის წაკითხული. Bitrix24-ის კატალოგი და საიტის ბინები ყოველ საღამოს 22:00-ზე იკითხება.</div>
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          <p style={{ margin: 0 }}>
            საიტის <b>{fmtNum(t.site)}</b> ბინიდან Bitrix24-ში <b>{fmtNum(t.matched)}</b> მოიძებნა. მათგან <b>{fmtNum(t.diff)}</b> ბინას რაღაც განსხვავდება,
            Bitrix24-ში კი <b>{fmtNum(t.only_bx)}</b> ბინა საიტზე საერთოდ არ ჩანს.
          </p>
          <div className="grid g4">
            <Kpi label="განსხვავდება" value={<span style={{ color: t.diff ? "var(--crit)" : "var(--good)" }}>{fmtNum(t.diff)}</span>}
              foot={APT_FIELDS.filter((k) => p.by_field[k]).map((k) => `${APT_FIELD_LABEL[k]} ${p.by_field[k]}`).join(" · ") || "არაფერი"} />
            <Kpi label="მხოლოდ Bitrix-ში" value={<span style={{ color: t.only_bx ? "var(--warn)" : undefined }}>{fmtNum(t.only_bx)}</span>} foot="საიტზე ასეთი ბინა არ არის" />
            <Kpi label="მხოლოდ საიტზე" value={<span style={{ color: t.only_site ? "var(--warn)" : undefined }}>{fmtNum(t.only_site)}</span>} foot="Bitrix-ის კატალოგში ვერ მოიძებნა" />
            <Kpi label="ემთხვევა" value={<span style={{ color: "var(--good)" }}>{fmtNum(t.ok + t.nfs)}</span>} foot={`მათ შორის NFS: ${fmtNum(t.nfs)}`} />
          </div>

          <section className="card stack">
            <div className="filters" role="group" aria-label="ფილტრები">
              <select className="input" aria-label="ჯგუფი" value={f.kind} onChange={(e) => set("kind", e.target.value as AptFilters["kind"])} style={{ maxWidth: 230 }}>
                <option value="">ყველა სხვაობა</option>
                {(Object.keys(APT_KIND_LABEL) as AptKind[]).map((k) => <option key={k} value={k}>{APT_KIND_LABEL[k]}</option>)}
              </select>
              <select className="input" aria-label="პროექტი" value={f.project} onChange={(e) => set("project", e.target.value)} style={{ maxWidth: 180 }}>
                <option value="">ყველა პროექტი</option>
                {projects.map((k) => <option key={k} value={k}>{APT_PROJECT_LABEL[k] ?? k}</option>)}
              </select>
              <select className="input" aria-label="რა განსხვავდება" value={f.field} onChange={(e) => set("field", e.target.value as AptFilters["field"])} style={{ maxWidth: 180 }}>
                <option value="">ნებისმიერი ველი</option>
                {APT_FIELDS.map((k) => <option key={k} value={k}>{APT_FIELD_LABEL[k]}</option>)}
              </select>
              <input className="input" type="search" placeholder="ბინის ნომერი" aria-label="ბინის ნომერი" value={f.q} onChange={(e) => set("q", e.target.value)} style={{ maxWidth: 160 }} />
              {any && <button type="button" className="btn ghost sm" onClick={() => { setF(EMPTY_APT_FILTERS); setLimit(PAGE); }}>გასუფთავება ✕</button>}
              <span className="small muted">ნაჩვენებია {fmtNum(Math.min(rows.length, limit))} / {fmtNum(rows.length)}</span>
              {canExport(profile) && <>
                <button type="button" className="btn sm" style={{ marginLeft: "auto" }} onClick={() => downloadCsv(`${name}.csv`, aptRowsForExport(rows))} disabled={!rows.length}>CSV ექსპორტი</button>
                <button type="button" className="btn sm" onClick={() => downloadExcel(`${name}.xls`, aptRowsForExport(rows), "ბინები")} disabled={!rows.length}>Excel</button>
              </>}
            </div>
            {!rows.length ? (
              <div className="empty">{any ? "ამ ფილტრით ბინა არ მოიძებნა." : "სხვაობა არ არის: Bitrix24 და საიტი ემთხვევა."}</div>
            ) : (
              <div className="table-wrap" style={{ maxHeight: "70vh" }}>
                <table className="t">
                  <thead>
                    <tr>
                      <th>ბინა</th><th>რა განსხვავდება</th><th>ველი</th>
                      <th style={{ textAlign: "right" }}>Bitrix24</th><th style={{ textAlign: "right" }}>საიტი</th>
                    </tr>
                  </thead>
                  <tbody>{rows.slice(0, limit).map((r) => <AptRowView key={`${r.kind}:${r.project}:${r.block}:${r.apt_no}:${r.bx_id}:${r.site_id}`} r={r} />)}</tbody>
                </table>
              </div>
            )}
            {rows.length > limit && <button type="button" className="btn sm" onClick={() => setLimit((x) => x + PAGE)}>კიდევ {fmtNum(Math.min(PAGE, rows.length - limit))}</button>}
          </section>

          <section className="card">
            <h3>როგორ ითვლება</h3>
            <p className="small muted" style={{ margin: 0 }}>
              ბინა წყვილდება პროექტით და ბინის ნომრით, ჰისნიში ბლოკითაც (ნომრები ბლოკებში მეორდება). Bitrix24-ში ერთ ბინას ხშირად რამდენიმე პროდუქტი აქვს
              (ძველი ფასების სიები; ასეთია {fmtNum(t.bx_with_dups)} ბინა). შედარებისთვის აიღება ერთი: ჯერ ის, რომელსაც სტატუსი აქვს, მერე ფართის ტიპით, მერე უახლესი.
              სწორედ ეს პროდუქტია მიბმული დილებზე. ფასი სხვაობად ითვლება 1 USD-დან, ფართი (საერთო ფართი) 0.05 მ²-დან, კვ/მ ფასი 0.5 USD-დან. ფასი, სტატუსი და ფართი
              სხვაობაა მაშინაც, როცა ერთ მხარეს ცარიელია; სართული, კვ/მ ფასი, განლაგება და საძინებლები მოწმდება, როცა ორივე მხარეს წერია.
              Bitrix-ის „NFS“ (გაყიდვაში არ არის) საიტზე „დაჯავშნილად“ ჩანს. ეს სხვაობად არ ითვლება, ასეთი ბინები ცალკე ჯგუფშია.
            </p>
          </section>
        </div>
      )}
    </>
  );
}

const money = (v: number | null) => (v === null ? "—" : `${fmtNum(v, Number.isInteger(v) ? 0 : 2)} $`);
const area = (v: number | null) => (v === null ? "—" : `${fmtNum(v, 2)} მ²`);
const plain = (v: string | number | null) => (v === null || v === "" ? "—" : String(v));

function cells(r: AptRow, k: AptField): [string, string] {
  switch (k) {
    case "price": return [money(r.bx_price), money(r.site_price)];
    case "status": return [plain(r.bx_status), plain(r.site_status)];
    case "area": return [area(r.bx_area), area(r.site_area)];
    case "floor": return [plain(r.bx_floor), plain(r.site_floor)];
    case "ppm": return [money(r.bx_ppm), money(r.site_ppm)];
    case "layout": return [plain(r.bx_layout), plain(r.site_layout)];
    case "bedrooms": return [plain(r.bx_bedrooms), plain(r.site_bedrooms)];
  }
}

function AptRowView({ r }: { r: AptRow }) {
  const shown: AptField[] = r.kind === "diff" ? r.diffs : r.kind === "nfs" ? ["status"] : ["price", "status", "area"];
  return (
    <>
      {shown.map((k, i) => {
        const [bx, site] = cells(r, k);
        const hot = r.kind === "diff" || r.kind === "nfs";
        return (
          <tr key={k}>
            {i === 0 && (
              <>
                <td rowSpan={shown.length} style={{ verticalAlign: "top" }}>
                  <div><b>{aptProjectLabel(r.project)}</b>{r.block && r.project === "HISNI" ? ` · ${r.block}` : ""} · №{r.apt_no}</div>
                  <div className="small muted num">
                    {r.bx_id ? `Bitrix ID ${r.bx_id}` : ""}{r.bx_dups > 1 ? ` (Bitrix-ში ${r.bx_dups} ჩანაწერი)` : ""}{r.site_id ? `${r.bx_id ? " · " : ""}საიტი ID ${r.site_id}` : ""}
                  </div>
                </td>
                <td rowSpan={shown.length} style={{ verticalAlign: "top" }}>
                  <span style={{ fontWeight: 700, color: KIND_TONE[r.kind] }}>{APT_KIND_LABEL[r.kind]}</span>
                </td>
              </>
            )}
            <td>{APT_FIELD_LABEL[k]}</td>
            <td className="num" style={{ textAlign: "right", fontWeight: hot ? 700 : 400 }}>{bx}</td>
            <td className="num" style={{ textAlign: "right", fontWeight: hot ? 700 : 400 }}>{site}</td>
          </tr>
        );
      })}
    </>
  );
}
