import { useState } from "react";
import { api } from "../../lib/api";
import { AdminUser, MODULES } from "../../lib/types";
import { fmtDateTime } from "../../lib/format";
import { Alert, Loading, Modal, useAsync } from "../../components/ui";
import { useAuth } from "../../auth";

function status(u: AdminUser) {
  if (!u.active) return <span className="pill off">გათიშული</span>;
  if (!u.confirmed_at && !u.last_sign_in_at) return <span className="pill warn">მოწვეული</span>;
  return <span className="pill ok">აქტიური</span>;
}

function genPassword() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const b = new Uint32Array(14); crypto.getRandomValues(b);
  return [...b].map((x) => a[x % a.length]).join("");
}

export function UsersAdmin() {
  const { profile } = useAuth();
  const res = useAsync(() => api.users(), []);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<AdminUser | null>(null);
  const [pw, setPw] = useState<AdminUser | null>(null);

  const act = async (fn: () => Promise<any>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ kind: "ok", text: ok }); res.reload(); } catch (e: any) { setMsg({ kind: "err", text: e.message }); }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row">
        <p className="muted" style={{ margin: 0 }}>მომხმარებელი იღებს მოწვევას ელ-ფოსტაზე, ბმულიდან თავად აყენებს პაროლს. ადმინისტრატორს ნებისმიერისთვის შეუძლია პაროლის დაყენება.</p>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setInvite(true)}>+ მომხმარებლის მოწვევა</button>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {res.loading && !res.data ? <Loading /> : res.error ? <Alert kind="err">{res.error}</Alert> : (
        <div className="card" style={{ padding: 8 }}>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>მომხმარებელი</th><th>როლი</th><th>მიმართულებები</th><th>სტატუსი</th><th>ბოლო შესვლა</th><th className="r">მოქმედებები</th></tr></thead>
              <tbody>
                {res.data!.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.full_name || "—"}</b><div className="small muted">{u.email}</div></td>
                    <td>{u.role === "admin" ? <span className="pill" style={{ background: "var(--bl-red)", color: "var(--bl-warm)" }}>ადმინი</span> : "მომხმარებელი"}</td>
                    <td>{u.role === "admin" ? <span className="muted small">ყველა</span> : u.modules.length ? u.modules.map((m) => <span key={m} className="pill" style={{ marginRight: 4 }}>{MODULES.find((x) => x.key === m)?.name ?? m}</span>) : <span className="muted small">არცერთი</span>}</td>
                    <td>{status(u)}</td>
                    <td className="small muted">{u.last_sign_in_at ? fmtDateTime(u.last_sign_in_at) : "—"}</td>
                    <td className="r" style={{ whiteSpace: "nowrap" }}>
                      <button className="btn sm" onClick={() => setEdit(u)}>წვდომა</button>{" "}
                      <button className="btn sm" onClick={() => setPw(u)}>პაროლი</button>{" "}
                      {!u.confirmed_at && !u.last_sign_in_at && <><button className="btn sm ghost" onClick={() => act(() => api.resend(u.id), `მოწვევა ხელახლა გაეგზავნა: ${u.email}`)}>ხელახლა გაგზავნა</button>{" "}</>}
                      {u.id !== profile?.id && <button className="btn sm ghost" onClick={() => act(() => api.updateUser(u.id, { active: !u.active }), u.active ? "მომხმარებელი გაითიშა" : "მომხმარებელი ჩაირთო")}>{u.active ? "გათიშვა" : "ჩართვა"}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {invite && <UserForm title="მომხმარებლის მოწვევა" onClose={() => setInvite(false)} onSave={async (v) => { await api.invite(v); setInvite(false); setMsg({ kind: "ok", text: `მოწვევა გაეგზავნა: ${v.email}` }); res.reload(); }} />}
      {edit && <UserForm title="წვდომის რედაქტირება" user={edit} self={edit.id === profile?.id} onClose={() => setEdit(null)}
        onDelete={edit.id !== profile?.id ? async () => { if (confirm(`წავშალო ${edit.email}?`)) { await api.deleteUser(edit.id); setEdit(null); res.reload(); } } : undefined}
        onSave={async (v) => { await api.updateUser(edit.id, { full_name: v.full_name, role: v.role as any, modules: v.modules }); setEdit(null); setMsg({ kind: "ok", text: "შენახულია" }); res.reload(); }} />}
      {pw && <PasswordForm user={pw} onClose={() => setPw(null)} onDone={() => { setPw(null); setMsg({ kind: "ok", text: `პაროლი დაყენდა: ${pw.email}` }); }} />}
    </div>
  );
}

function UserForm({ title, user, self, onClose, onSave, onDelete }: {
  title: string; user?: AdminUser; self?: boolean; onClose: () => void;
  onSave: (v: { email: string; full_name: string; role: string; modules: string[] }) => Promise<void>; onDelete?: () => Promise<void>;
}) {
  const [email, setEmail] = useState(user?.email ?? "");
  const [name, setName] = useState(user?.full_name ?? "");
  const [role, setRole] = useState(user?.role ?? "user");
  const [mods, setMods] = useState<string[]>(user?.modules ?? ["sales"]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr(null);
    try { await onSave({ email, full_name: name, role, modules: mods }); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} actions={<>
      {onDelete && <button className="btn ghost" style={{ marginRight: "auto", color: "var(--bl-red)" }} onClick={() => onDelete().catch((e) => setErr(e.message))}>წაშლა</button>}
      <button className="btn" onClick={onClose}>გაუქმება</button>
      <button className="btn primary" disabled={busy || (!user && !email)} onClick={save}>{busy ? "…" : user ? "შენახვა" : "მოწვევის გაგზავნა"}</button>
    </>}>
      <div className="stack">
        {err && <Alert kind="err">{err}</Alert>}
        <label className="field">ელ-ფოსტა<input className="input" type="email" value={email} disabled={!!user} onChange={(e) => setEmail(e.target.value)} placeholder="name@biograpi.ge" /></label>
        <label className="field">სახელი და გვარი<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">როლი
          <select className="input" value={role} disabled={self} onChange={(e) => setRole(e.target.value as any)}>
            <option value="user">მომხმარებელი — მხოლოდ მონიშნული მიმართულებები</option>
            <option value="admin">ადმინისტრატორი — ყველა მიმართულება + მართვა</option>
          </select>
        </label>
        {role !== "admin" && (
          <div className="field">მიმართულებები
            <div className="row">
              {MODULES.map((m) => (
                <label key={m.key} className="check">
                  <input type="checkbox" checked={mods.includes(m.key)} onChange={(e) => setMods(e.target.checked ? [...mods, m.key] : mods.filter((x) => x !== m.key))} />
                  {m.name}{!m.enabled && <span className="muted small">(მალე)</span>}
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function PasswordForm({ user, onClose, onDone }: { user: AdminUser; onClose: () => void; onDone: () => void }) {
  const [pw, setPw] = useState(genPassword());
  const [show, setShow] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="პაროლის დაყენება" onClose={onClose} actions={<>
      <button className="btn" onClick={onClose}>გაუქმება</button>
      <button className="btn primary" disabled={busy || pw.length < 8} onClick={async () => { setBusy(true); setErr(null); try { await api.setPassword(user.id, pw); onDone(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>{busy ? "…" : "დაყენება"}</button>
    </>}>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>{user.email} — ახალი პაროლი მაშინვე ამოქმედდება. გადაეცი მომხმარებელს უსაფრთხო არხით.</p>
        {err && <Alert kind="err">{err}</Alert>}
        <div className="row">
          <input className="input" style={{ flex: 1 }} type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn sm" onClick={() => setShow(!show)}>{show ? "დამალვა" : "ჩვენება"}</button>
          <button className="btn sm" onClick={() => setPw(genPassword())}>გენერირება</button>
          <button className="btn sm" onClick={() => navigator.clipboard?.writeText(pw)}>კოპირება</button>
        </div>
        <span className="small muted">მინიმუმ 8 სიმბოლო</span>
      </div>
    </Modal>
  );
}
