import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { ALL_TIME_SALES_QUERY } from "../../lib/salesRange";
import { fmtDateTime } from "../../lib/format";
import { GROUP_LABEL, GROUP_ORDER, Group, Settings, Stage } from "../../lib/types";
import { Alert, Loading, useAsync } from "../../components/ui";
import { SYNC_CONTINUATION_LIMIT, syncCallShouldContinue, syncProgressText, syncTriggerLabel } from "../../lib/domain";

const schedLabel = (m: number) => (m >= 1440 ? "ყოველდღე 22:00-ზე (თბილისის დრო)" : `ყოველ ${m} წუთში`);

export function BitrixAdmin() {
  const runs = useAsync(() => api.syncRuns(), []);
  const sched = useAsync(() => api.syncSchedule(), []);
  const state = useAsync(() => api.syncState(), []);
  // მხოლოდ პარამეტრები: მთელი გაყიდვების მონაცემი ამ გვერდს არ სჭირდება.
  const data = useAsync(() => api.settings(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [minutes, setMinutes] = useState(1440);
  const [since, setSince] = useState("");
  const [cats, setCats] = useState("0");

  useEffect(() => { if (sched.data !== undefined) setMinutes(sched.data || 1440); }, [sched.data]);
  useEffect(() => { if (data.data) { setSince(data.data.sync.since); setCats(data.data.sync.categories.join(",")); } }, [data.data]);
  // სანამ ნამდვილი მნიშვნელობები არ ჩაიტვირთება, ფორმა ნაგულისხმევს აჩვენებს — შენახვა მაშინ ჩაკეტილია,
  // რომ „გამორთული“ ან „0“ შემთხვევით არ შეინახოს.
  const schedReady = sched.data !== undefined && !sched.loading;
  const volumeReady = data.data !== undefined;

  async function runFull() {
    setBusy("run"); setMsg({ kind: "info", text: "სინქრონიზაცია მიმდინარეობს… პირველ ჯერზე შეიძლება რამდენიმე წუთი დასჭირდეს." });
    try {
      let r: any; let n = 0;
      do {
        r = await api.sync("run", { force: n === 0 });
        n++;
        if (syncCallShouldContinue({ done: r.done, busy: r.busy, calls: n })) {
          setMsg({ kind: "info", text: syncProgressText({ step: n, phase: r.phase, deals: r.stats?.deals }) });
        }
      } while (syncCallShouldContinue({ done: r.done, busy: r.busy, calls: n, limit: SYNC_CONTINUATION_LIMIT }));
      const finished = `დასრულდა: ${r.stats?.deals ?? 0} გარიგება განახლდა${r.history_mode === "snapshot" ? " · ⚠ crm.stagehistory.list მიუწვდომელია — ისტორია ფიქსირდება სინქრონიზაციის მომენტიდან" : ""}`;
      const stopped = n >= SYNC_CONTINUATION_LIMIT && !r.done && !r.busy
        ? `ნაწილი შესრულდა (${n} ნაბიჯი, ${r.stats?.deals ?? 0} გარიგება). კიდევ დააჭირე „სინქრონიზაცია ახლავე“, რომ გაგრძელდეს.`
        : (r.message ?? "გაგრძელდება ავტომატურად");
      setMsg(r.done ? { kind: "ok", text: finished } : { kind: "info", text: stopped });
    } catch (e: any) { setMsg({ kind: "err", text: e.message }); }
    setBusy(null); runs.reload(); state.reload();
  }
  const simple = async (key: string, fn: () => Promise<any>, ok: (r: any) => string) => {
    setBusy(key); setMsg(null);
    try { const r = await fn(); setMsg({ kind: "ok", text: ok(r) }); } catch (e: any) { setMsg({ kind: "err", text: e.message }); }
    setBusy(null); runs.reload(); sched.reload();
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <SyncHealthCard stamp={runs.data} />
      <div className="grid g2">
        <div className="card stack">
          <h3>სინქრონიზაცია</h3>
          <p className="muted small" style={{ margin: 0 }}>მონაცემები მოდის Bitrix24-ის inbound webhook-ით (crm.biograpi.ge). ყოველი გაშვება იღებს მხოლოდ შეცვლილ გარიგებებს.</p>
          <div className="row">
            <button className="btn primary" disabled={!!busy} onClick={runFull}>{busy === "run" ? "მიმდინარეობს…" : "სინქრონიზაცია ახლავე"}</button>
            <button className="btn" disabled={!!busy} onClick={() => simple("test", () => api.sync("test"), (r) => `კავშირი მუშაობს ✓ ბოლო გარიგება: #${r.sample?.ID ?? "—"}`)}>კავშირის შემოწმება</button>
          </div>
          <div className="row">
            <label className="field" style={{ flex: 1 }}>ავტომატური სინქრონიზაცია
              <select className="input" value={minutes} disabled={!schedReady} onChange={(e) => setMinutes(Number(e.target.value))}>
                <option value={0}>გამორთული</option>
                <option value={1440}>ყოველ 24 საათში (22:00-ზე)</option>
                {[5, 10, 15, 30].map((m) => <option key={m} value={m}>ყოველ {m} წუთში</option>)}
              </select>
            </label>
            <button className="btn" style={{ alignSelf: "end" }} disabled={!!busy || !schedReady} onClick={() => simple("sched", () => api.sync("schedule", { minutes }), (r) => r.result === "disabled" ? "ავტომატური სინქრონიზაცია გამოირთო" : `ჩაირთო: ${schedLabel(minutes)}`)}>შენახვა</button>
          </div>
          <div className="small muted">ახლა: {!schedReady ? "იტვირთება…" : sched.data ? schedLabel(sched.data) : "გამორთულია"} · ისტორიის რეჟიმი: {state.data?.history_mode === "snapshot" ? "სნეპშოტი (stagehistory მიუწვდომელია)" : "Bitrix stage history"}</div>
        </div>

        <div className="card stack">
          <h3>მოცულობა</h3>
          <label className="field">საიდან წამოვიღოთ გარიგებები <span className="hint">შექმნის თარიღი — შეცვლისას სრული ხელახალი სინქრონიზაცია მოხდება</span>
            <input className="input" type="date" value={since} disabled={!volumeReady} onChange={(e) => setSince(e.target.value)} />
          </label>
          <label className="field">ფანელის (კატეგორიის) ID-ები <span className="hint">0 = გაყიდვები, 3 = After Sale, 4 = გაუქმებული ხელშეკრულებები. რამდენიმე — მძიმით. ნაგულისხმევი: 0, 3, 4</span>
            <input className="input" value={cats} disabled={!volumeReady} onChange={(e) => setCats(e.target.value)} />
          </label>
          <div className="row">
            <button className="btn" disabled={!!busy || !volumeReady} onClick={() => simple("save", async () => { await api.saveSetting("sync", { since, categories: cats.split(",").map((x) => Number(x.trim())).filter((x) => Number.isFinite(x)) }); }, () => "შენახულია — შემდეგი სინქრონიზაცია ახალ პარამეტრებს გამოიყენებს")}>შენახვა</button>
            <button className="btn ghost" disabled={!!busy} onClick={() => confirm("სრული ხელახალი სინქრონიზაცია? (არსებული მონაცემები გადაიწერება)") && simple("reset", () => api.sync("reset"), () => "მზადაა — დააჭირე „სინქრონიზაცია ახლავე“")}>სრული გადატვირთვა</button>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 10 }}>ბოლო გაშვებები</h3>
        {runs.loading && !runs.data ? <Loading /> : (
          <table className="t">
            <thead><tr><th>დაწყება</th><th>ტიპი</th><th>სტატუსი</th><th>ეტაპი</th><th className="r">გარიგებები</th><th>შეტყობინება</th></tr></thead>
            <tbody>{(runs.data ?? []).map((r: any) => (
              <tr key={r.id}><td className="small">{fmtDateTime(r.started_at)}</td><td>{syncTriggerLabel(r.trigger)}</td>
                <td><span className={`pill ${r.status === "done" ? "ok" : r.status === "error" ? "g-lost" : "warn"}`}>{({ done: "დასრულდა", error: "შეცდომა", running: "მიმდინარე", partial: "ნაწილობრივ" } as any)[r.status] ?? r.status}</span></td>
                <td className="small">{r.phase}</td><td className="r">{r.stats?.deals ?? 0}</td><td className="small muted clip" style={{ maxWidth: 380 }} title={r.message ?? ""}>{r.message}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function StagesAdmin() {
  const res = useAsync(() => api.salesData(), []);
  const [msg, setMsg] = useState<string | null>(null);
  if (res.loading && !res.data) return <Loading />;
  if (res.error) return <Alert kind="err">{res.error}</Alert>;
  const { stages, settings } = res.data!;
  const byCat = new Map<number, Stage[]>();
  stages.forEach((s) => byCat.set(s.category_id, [...(byCat.get(s.category_id) ?? []), s]));
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Alert>ჯგუფი განსაზღვრავს ფანელს და Lead/Cycle Time-ს: <b>აქტიური</b> → Cycle Time-ის დასაწყისი, <b>კონტრაქტი</b> → წარმატებული დახურვა, <b>წაგებული</b> → წარუმატებელი დახურვა. ნაგულისხმევი მნიშვნელობები Excel-ის ანალიზის მიხედვით არის დაყენებული.</Alert>
      {msg && <Alert kind="ok">{msg}</Alert>}
      <div className="card row">
        <label className="field" style={{ minWidth: 320 }}>Cycle Time იწყება ჯგუფიდან
          <select className="input" value={settings.cycle_start_group} onChange={async (e) => { await api.saveSetting("cycle_start_group", e.target.value); setMsg("შენახულია"); res.reload(); }}>
            {(["lead", "active", "booked"] as Group[]).map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
          </select>
        </label>
      </div>
      {[...byCat].map(([cat, list]) => (
        <div className="card" key={cat}>
          <h3 style={{ marginBottom: 10 }}>ფანელი #{cat}</h3>
          <table className="t">
            <thead><tr><th>ეტაპი</th><th>ID</th><th>Bitrix სემანტიკა</th><th>ჯგუფი</th></tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id}>
                <td><b>{s.name}</b></td><td className="small muted">{s.id}</td>
                <td className="small">{s.semantics === "S" ? "წარმატება" : s.semantics === "F" ? "წარუმატებელი" : "პროცესი"}</td>
                <td>
                  <select className="input" style={{ height: 32 }} value={s.grp} onChange={async (e) => { await api.setStageGroup(s.id, e.target.value as Group); setMsg(`„${s.name}“ → ${GROUP_LABEL[e.target.value as Group]}`); res.reload(); }}>
                    {GROUP_ORDER.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
                  </select>
                  {s.grp_locked && <span className="small muted"> ✎</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
      {!stages.length && <div className="empty">ეტაპები ჯერ არ არის ჩატვირთული — გაუშვი სინქრონიზაცია.</div>}
    </div>
  );
}

export function FieldsAdmin() {
  const data = useAsync(() => api.salesData(), []);
  const fields = useAsync(() => api.bxFields(), []);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  if ((data.loading && !data.data) || (fields.loading && !fields.data)) return <Loading />;
  if (data.error || fields.error) return <Alert kind="err">{data.error ?? fields.error}</Alert>;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Alert>ველები ავტომატურად მოიძებნება Bitrix-ში არსებული ქართული სახელით (მაგ. „პროექტი“, „რა არხით გაიგო ინფორმაცია“, „ბინის №“). თუ რომელიმე არ მოიძებნა ან არასწორია — აირჩიე ხელით და დააჭირე „ხელახლა დამუშავება“ (Bitrix-ის გამოძახება არ სჭირდება).</Alert>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="card">
        <table className="t">
          <thead><tr><th>ველი პორტალზე</th><th>Bitrix24-ის ველი</th></tr></thead>
          <tbody>{data.data!.fieldMap.map((m) => (
            <tr key={m.key}>
              <td><b>{m.label_ka}</b></td>
              <td>
                <select className="input" style={{ height: 32, minWidth: 340 }} value={m.field_code ?? ""} onChange={async (e) => { await api.setFieldMap(m.key, e.target.value || null); data.reload(); }}>
                  <option value="">— არ არის მიბმული —</option>
                  {fields.data!.map((f) => <option key={f.code} value={f.code}>{f.label} ({f.code}{f.type ? `, ${f.type}` : ""})</option>)}
                </select>
              </td>
            </tr>
          ))}</tbody>
        </table>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={async () => {
            try {
              let total = 0, from_id = 0, r: any;
              do {
                setMsg({ kind: "ok", text: `მიმდინარეობს… დამუშავდა ${total}` });
                r = await api.sync("remap", { from_id });
                total += r.remapped ?? 0; from_id = r.next_id ?? 0;
              } while (r && r.done === false);
              setMsg({ kind: "ok", text: `ხელახლა დამუშავდა ${total} გარიგება` });
            } catch (e: any) { setMsg({ kind: "err", text: e.message }); }
          }}>ხელახლა დამუშავება</button>
          <span className="small muted">ფართი, ფასი 1 მ² და ჯამი, თუ ველი არ არის მიბმული, აიღება გარიგების პროდუქტებიდან (ბინა, ერთეული მ²) ან „თანხიდან“.</span>
        </div>
      </div>
    </div>
  );
}

export function ScheduleAdmin() {
  const data = useAsync(() => api.settings(), []);
  const hol = useAsync(() => api.holidays(), []);
  const [ws, setWs] = useState<Settings["work_schedule"] | null>(null);
  const [day, setDay] = useState(""); const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (data.data) setWs(data.data.work_schedule); }, [data.data]);
  if (!ws) return <Loading />;
  const DAYS = ["ორშ", "სამ", "ოთხ", "ხუთ", "პარ", "შაბ", "კვი"];
  return (
    <div className="stack" style={{ gap: 16 }}>
      {msg && <Alert kind="ok">{msg}</Alert>}
      <div className="grid g2">
        <div className="card stack">
          <h3>სამუშაო გრაფიკი</h3>
          <p className="muted small" style={{ margin: 0 }}>Lead Time და Cycle Time ითვლის მხოლოდ ამ დროს (თბილისის დრო, UTC+4).</p>
          <div className="row">{DAYS.map((d, i) => (
            <label key={d} className="check"><input type="checkbox" checked={ws.days.includes(i + 1)} onChange={(e) => setWs({ ...ws, days: e.target.checked ? [...ws.days, i + 1].sort() : ws.days.filter((x) => x !== i + 1) })} />{d}</label>
          ))}</div>
          <div className="row">
            <label className="field">დაწყება<input className="input" type="time" value={ws.start} onChange={(e) => setWs({ ...ws, start: e.target.value })} /></label>
            <label className="field">დასრულება<input className="input" type="time" value={ws.end} onChange={(e) => setWs({ ...ws, end: e.target.value })} /></label>
          </div>
          <div><button className="btn primary" onClick={async () => { await api.saveSetting("work_schedule", ws); setMsg("გრაფიკი შენახულია"); }}>შენახვა</button></div>
        </div>
        <div className="card stack">
          <h3>დასვენების დღეები</h3>
          <p className="muted small" style={{ margin: 0 }}>არასავალდებულო — აქ დამატებული დღეები სამუშაო დროში არ ჩაითვლება.</p>
          <div className="row">
            <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            <input className="input" placeholder="დასახელება" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
            <button className="btn" disabled={!day} onClick={async () => { await api.addHoliday(day, name); setDay(""); setName(""); hol.reload(); }}>დამატება</button>
          </div>
          <table className="t"><tbody>{(hol.data ?? []).map((h) => (
            <tr key={h.day}><td className="num">{h.day}</td><td>{h.name}</td><td className="r"><button className="btn sm ghost" onClick={async () => { await api.removeHoliday(h.day); hol.reload(); }}>წაშლა</button></td></tr>
          ))}</tbody></table>
          {!hol.data?.length && <span className="small muted">არ არის დამატებული</span>}
        </div>
      </div>
    </div>
  );
}

export function MappingAdmin() {
  const data = useAsync(() => api.salesData(false, ALL_TIME_SALES_QUERY), []);
  const [sg, setSg] = useState<Record<string, string> | null>(null);
  const [pa, setPa] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (data.data) { setSg({ ...data.data.settings.source_groups }); setPa({ ...data.data.settings.project_aliases }); } }, [data.data]);
  if (!sg || !pa || !data.data) return <Loading />;
  const sources = [...new Set(data.data.deals.map((d) => d.source_name).filter(Boolean) as string[])].sort();
  const raws = [...new Set(data.data.deals.map((d) => d.project_raw).filter(Boolean) as string[])].sort();
  const groups = [...new Set(["ციფრული", "ბროკერები & პარტნიორები", "არსებული კლიენტები & რეფერალი", "ზარები", "ოფისის ვიზიტი", ...Object.values(sg)])];
  return (
    <div className="stack" style={{ gap: 16 }}>
      {msg && <Alert kind="ok">{msg}</Alert>}
      <div className="grid g2">
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}><h3>წყაროების ჯგუფები</h3><span className="spacer" /><button className="btn sm primary" onClick={async () => { await api.saveSetting("source_groups", sg); setMsg("წყაროების ჯგუფები შენახულია"); }}>შენახვა</button></div>
          <datalist id="sgroups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
          <table className="t"><tbody>{sources.map((s) => (
            <tr key={s}><td>{s}</td><td><input className="input" style={{ height: 32 }} list="sgroups" value={sg[s] ?? ""} placeholder="სხვა" onChange={(e) => setSg({ ...sg, [s]: e.target.value })} /></td></tr>
          ))}</tbody></table>
        </div>
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}><h3>პროექტების გაერთიანება</h3><span className="spacer" /><button className="btn sm primary" onClick={async () => { const clean = Object.fromEntries(Object.entries(pa).filter(([, v]) => v.trim())); await api.saveSetting("project_aliases", clean); setMsg("პროექტების შესაბამისობა შენახულია"); }}>შენახვა</button></div>
          <p className="small muted" style={{ marginTop: 0 }}>ავტომატურად: დიდი ასოები, „Real estate“/„PreSale“ და after_hours ჭდეები იშლება. აქ შეგიძლია ხელით მიუთითო.</p>
          <table className="t"><thead><tr><th>Bitrix-ში</th><th>პორტალზე</th></tr></thead><tbody>{raws.map((r) => (
            <tr key={r}><td className="small">{r}</td><td><input className="input" style={{ height: 32 }} value={pa[r] ?? ""} placeholder="ავტომატური" onChange={(e) => setPa({ ...pa, [r]: e.target.value })} /></td></tr>
          ))}</tbody></table>
        </div>
      </div>
    </div>
  );
}

const PHASE_LABEL: Record<string, string> = {
  done: "დასრულებული", meta: "ველები და ეტაპები", deals: "გარიგებები", details: "დეტალები", history: "ისტორია",
  booked_history: "ჯავშნების ისტორია", finish: "ტასკები, ჩარიცხვები, ფასები", reconcile: "წაშლილების შემოწმება",
};

/** სინქის მდგომარეობა ერთ ხაზზე: ბოლო წარმატება, შეცდომები, მიმდინარე ეტაპი, გაფრთხილების წერილი. */
export function SyncHealthCard({ stamp }: { stamp?: unknown }) {
  const h = useAsync(() => api.syncHealth(), [stamp]);
  const d = h.data;
  if (h.error || !d) return null;
  const ageH = d.last_success ? (Date.now() - Date.parse(d.last_success)) / 3_600_000 : Infinity;
  const tone = d.errors_24h > 0 || ageH > 26 ? "g-lost" : ageH > 2.5 ? "warn" : "ok";
  return (
    <div className="card">
      <div className="row" style={{ gap: 16, flexWrap: "wrap", alignItems: "baseline" }}>
        <h3 style={{ margin: 0 }}>სინქის მდგომარეობა</h3>
        <span className={`pill ${tone}`}>{tone === "ok" ? "წესრიგშია" : tone === "warn" ? "დიდი ხანია არ განახლებულა" : "საჭიროებს ყურადღებას"}</span>
        <span className="small"><b>ბოლო წარმატებული:</b> {d.last_success ? fmtDateTime(d.last_success) : "—"}</span>
        <span className="small"><b>შეცდომა:</b> 24 სთ — {d.errors_24h}, 7 დღე — {d.errors_7d}</span>
        <span className="small"><b>გაშვება 24 სთ-ში:</b> {d.runs_24h}</span>
        <span className="small"><b>ეტაპი:</b> {PHASE_LABEL[d.cycle_phase] ?? d.cycle_phase}</span>
        {d.alert?.state === "problem" && <span className="small" style={{ color: "var(--crit)" }}>გაფრთხილების წერილი გაიგზავნა {d.alert.sent_at ? fmtDateTime(d.alert.sent_at) : ""}</span>}
      </div>
      <p className="small muted" style={{ margin: "8px 0 0" }}>ავტომატურად: 09:00–20:00 ყოველ საათში (მხოლოდ შეცვლილი გარიგებები) და 22:00-ზე სრული. პრობლემისას წერილი მოდის g.dvali@biograpi.ge-ზე.</p>
    </div>
  );
}
