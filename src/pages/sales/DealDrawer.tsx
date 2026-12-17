import { useSales } from "./common";
import { fmtWork } from "../../lib/worktime";
import { fmtDate, fmtDateTime, fmtDay, fmtMoney, fmtNum } from "../../lib/format";
import { GROUP_LABEL } from "../../lib/types";
import { useAuth } from "../../auth";
import { displayPersonName, displayPersonalId, productTypeLabel, safeBitrixPortal } from "../../lib/domain";
import { projectColor } from "../../lib/brand";
import { Drawer } from "../../components/ui";

export function DealDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const { all, cal, data } = useSales();
  const { profile } = useAuth();
  const d = all.find((x) => x.id === id);
  if (!d) return null;
  const portal = safeBitrixPortal(data.settings.bitrix_portal_url);
  return (
    <Drawer onClose={onClose}>
      <div className="row" style={{ marginBottom: 6 }}>
        <span className={`pill g-${d.grp}`}>{GROUP_LABEL[d.grp]}</span>
        <span className="spacer" />
        <a className="btn sm" href={`${portal}/crm/deal/details/${d.id}/`} target="_blank" rel="noreferrer">Bitrix24-ში გახსნა ↗</a>
        <button className="btn sm ghost" onClick={onClose} aria-label="დახურვა">✕</button>
      </div>
      <h2>{d.title ?? `გარიგება #${d.id}`}</h2>
      <p className="muted" style={{ marginTop: 4 }}>{displayPersonName(profile, d.contact_name)} · შექმნილია {fmtDateTime(d.date_create)}</p>

      <div className="grid g2" style={{ margin: "16px 0" }}>
        <div className="kpi dark"><div className="label">Lead Time</div><div className="value" style={{ fontSize: 22 }}>{fmtWork(d.leadMin, cal)}</div><div className="foot">{d.contractAt !== null ? "გადასამოწმებელ ხელშეკრულებამდე" : d.outcome === "open" ? "ღიაა — დღემდე" : "წაგებამდე"}</div></div>
        <div className="kpi accent"><div className="label">Cycle Time</div><div className="value" style={{ fontSize: 22 }}>{d.cycleMin === null ? "არ დაწყებულა" : fmtWork(d.cycleMin, cal)}</div><div className="foot">{d.cycleStart ? `დაწყება ${fmtDate(d.cycleStart)}` : "აქტიურ ეტაპზე არ გადასულა"}</div></div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3 style={{ marginBottom: 10 }}>გარიგება</h3>
        <dl className="kv">
          <dt>ეტაპი</dt><dd>{d.stageName}</dd>
          <dt>გარიგების ტიპი</dt><dd>{d.deal_type === "cancel" ? "გაუქმება" : d.deal_type === "change" ? "ბინის ცვლილება" : d.deal_type === "sale" ? "გაყიდვა" : "სხვა"}</dd>
          <dt>პირადი ნომერი</dt><dd>{displayPersonalId(profile, d.personal_id)}</dd>
          {d.deal_type === "change" && <><dt>changed Deal</dt><dd>{d.changed_deal_id || "—"}</dd><dt>გადაცვლის თარიღი</dt><dd>{fmtDay(d.change_date || d.contract_date)}</dd><dt>ტიპი</dt><dd>{productTypeLabel(d.product_type)}</dd><dt>საკომისიო</dt><dd>{fmtMoney(d.commission, d.currency ?? "USD")}</dd></>}
          {d.contract_cancel_date && <><dt>გაუქმების თარიღი</dt><dd>{fmtDay(d.contract_cancel_date)}</dd></>}
          {d.cancel_type && <><dt>გაუქმების ტიპი</dt><dd>{d.cancel_type}</dd></>}
          {d.cancel_penalty != null && <><dt>ჯარიმა</dt><dd>{fmtMoney(d.cancel_penalty, d.currency ?? "USD")}</dd></>}
          {d.cancel_commission != null && <><dt>მოშლის საკომისიო</dt><dd>{fmtMoney(d.cancel_commission, d.currency ?? "USD")}</dd></>}
          <dt>წყარო</dt><dd>{d.source}</dd>
          <dt>რა არხით გაიგო</dt><dd>{d.channelLabel}</dd>
          <dt>პასუხისმგებელი</dt><dd>{d.responsible}</dd>
          <dt>პროექტი</dt><dd><span className="pill" style={{ background: "transparent", padding: 0 }}><span className="dot" style={{ color: projectColor(d.project) }} />{d.project}</span>{d.project_raw && d.project_raw !== d.project ? <span className="muted small"> ({d.project_raw})</span> : null}</dd>
          {d.utm_source && <><dt>UTM</dt><dd>{[d.utm_source, d.utm_campaign].filter(Boolean).join(" / ")}</dd></>}
        </dl>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3 style={{ marginBottom: 10 }}>ბინის მონაცემები</h3>
        <dl className="kv">
          <dt>ბლოკი / სართული</dt><dd>{d.block ?? "—"} / {d.floor ?? "—"}</dd>
          <dt>ბინის №</dt><dd>{d.apartment_no ?? "—"}</dd>
          {d.apt_type && <><dt>ტიპი</dt><dd>{d.apt_type}</dd></>}
          <dt>ფართი</dt><dd>{d.apt.area ? `${fmtNum(d.apt.area, 1)} მ²` : "—"}</dd>
          <dt>ფასი 1 მ²</dt><dd>{fmtMoney(d.apt.priceSqm, d.currency ?? "USD")}</dd>
          <dt>ჯამური ფასი</dt><dd>{fmtMoney(d.apt.total, d.currency ?? "USD")}</dd>
        </dl>
        {d.apt.products.length > 0 && (
          <table className="t" style={{ marginTop: 12 }}>
            <thead><tr><th>პროდუქტი</th><th className="r">ფასი</th><th className="r">რაოდ.</th><th className="r">ჯამი</th></tr></thead>
            <tbody>{d.apt.products.map((p) => <tr key={p.row_id}><td>{p.product_name}</td><td className="r">{fmtNum(p.price)}</td><td className="r">{fmtNum(p.quantity, 2)} {p.measure ?? ""}</td><td className="r">{fmtNum(p.sum)}</td></tr>)}</tbody>
          </table>
        )}
      </div>

      {d.comments && <div className="card" style={{ marginBottom: 14 }}><h3 style={{ marginBottom: 8 }}>კომენტარი</h3><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{d.comments}</p></div>}

      <div className="card">
        <h3 style={{ marginBottom: 4 }}>ეტაპების ისტორია</h3>
        <div className="sub">დრო თითოეულ ეტაპზე — მხოლოდ სამუშაო საათები</div>
        <ul className="timeline">
          {d.segments.map((s, i) => (
            <li key={i}>
              <span className={`node ${s.open ? "open" : ""}`} />
              <div><b>{s.stage}</b><div className="small muted">{fmtDateTime(s.from)} · {GROUP_LABEL[s.grp]}</div></div>
              <div className="num" style={{ fontWeight: 700 }}>{s.grp === "lost" && !s.open ? "" : fmtWork(s.minutes, cal, true)}{s.open && <span className="small muted"> (მიმდინარე)</span>}</div>
            </li>
          ))}
        </ul>
      </div>
    </Drawer>
  );
}
