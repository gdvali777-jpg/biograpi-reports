import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { AdminUser, MODULES } from "../../lib/types";
import { fmtDateTime } from "../../lib/format";
import { Alert, Loading, Modal, useAsync } from "../../components/ui";
import { useAuth } from "../../auth";
import { PROJECT_COLORS } from "../../lib/brand";
import { INVITE_EXPIRY_DAYS, dayFromUntil, templateDraft, todayTbilisi, untilFromDay, untilLabel, type RoleTemplate } from "../../lib/adminGrants";
import { EMPTY_USER_FILTER, USER_STATE_LABEL, accessSummary, filterUsers, userState, visibleReports, type UserFilter, type UserState } from "../../lib/adminView";
import {
  MODULE_KEYS, MODULE_LABEL, REPORT_KEYS, REPORT_LABEL, REPORT_MODULE, ROLE_LABEL,
  ADMIN_USER_MSG, AppRole, ReportKey, adminUserRowControls, defaultGrants, isProtectedCaller, isProtectedSuperAdmin, normalizeRole, passwordError,
  type AdminUsersActor,
} from "../../lib/domain";

const STATE_PILL: Record<UserState, string> = { disabled: "off", invited: "warn", never: "warn", active: "ok" };
function status(u: AdminUser) {
  const st = userState(u);
  const title = st === "invited" || st === "never" ? `თუ ${INVITE_EXPIRY_DAYS} დღეში არ შევა, ანგარიში ავტომატურად გაითიშება. ხელახალი ბმული ან ჩართვა ვადას თავიდან იწყებს.` : undefined;
  return <span className={`pill ${STATE_PILL[st]}`} title={title}>{USER_STATE_LABEL[st]}</span>;
}

function genPassword() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const b = new Uint32Array(14); crypto.getRandomValues(b);
  return [...b].map((x) => a[x % a.length]).join("");
}

const PROJECTS = Object.keys(PROJECT_COLORS);

/** Auth-ის ელ-ფოსტა არის გამომძახებლის იდენტობა. profiles.email ცალკე რჩება და დაცულობას არ ანიჭებს. */
export function adminActor(
  profile: { id: string; email: string; role: string; active: boolean } | null | undefined,
  authEmail?: string | null,
): AdminUsersActor | null {
  if (!profile) return null;
  const auth = (authEmail ?? "").trim();
  return {
    id: profile.id,
    email: auth || profile.email,
    profileEmail: profile.email,
    role: profile.role,
    active: profile.active,
  };
}

export function UsersAdmin() {
  const { profile, session } = useAuth();
  const actor = adminActor(profile, session?.user?.email);
  const res = useAsync(() => api.users(), []);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<AdminUser | null>(null);
  const [pw, setPw] = useState<AdminUser | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [view, setView] = useState<AdminUser | null>(null);
  const [filter, setFilter] = useState<UserFilter>(EMPTY_USER_FILTER);
  const shown = useMemo(() => filterUsers(res.data ?? [], filter), [res.data, filter]);

  const act = async (fn: () => Promise<any>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ kind: "ok", text: ok }); res.reload(); } catch (e: any) { setMsg({ kind: "err", text: e.message }); }
  };

  const openLink = async (u: AdminUser) => {
    setLinking(u.id); setMsg(null);
    try {
      const created = await api.authLink(u.id, u.email);
      if (!created?.invite_link) throw new Error("ბმული ვერ შეიქმნა");
      setIssued({
        email: u.email,
        link: created.invite_link,
        code: typeof created.code === "string" ? created.code : undefined,
        kind: created.kind === "recovery" ? "recovery" : "invite",
      });
    } catch (e: any) { setMsg({ kind: "err", text: e.message }); }
    finally { setLinking(null); }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row">
        <p className="muted" style={{ margin: 0 }}>ოთხი როლი: სუპერ ადმინი, აღმასრულებელი, დეპარტამენტის ხელმძღვანელი, დამკვირვებელი. მიმართულება, რეპორტი, პროექტი და ექსპორტი/პერსონალური მონაცემი ცალ-ცალკე ირთვება. G.dvali@biograpi.ge ყოველთვის სუპერ ადმინია.</p>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setInvite(true)}>+ მომხმარებლის მოწვევა</button>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {res.data && (
        <div className="filters" role="group" aria-label="მომხმარებლების ფილტრი">
          <input className="input" type="search" placeholder="სახელი ან ელ-ფოსტა" aria-label="ძებნა" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} style={{ maxWidth: 260 }} />
          <select className="input" aria-label="როლი" value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value })} style={{ maxWidth: 220 }}>
            <option value="">ყველა როლი</option>
            {(["super_admin", "executive", "department_head", "viewer"] as const).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
          <select className="input" aria-label="სტატუსი" value={filter.state} onChange={(e) => setFilter({ ...filter, state: e.target.value as UserFilter["state"] })} style={{ maxWidth: 200 }}>
            <option value="">ყველა სტატუსი</option>
            {(Object.keys(USER_STATE_LABEL) as UserState[]).map((k) => <option key={k} value={k}>{USER_STATE_LABEL[k]}</option>)}
          </select>
          <span className="small muted">{shown.length} / {res.data.length}</span>
          {(filter.q || filter.role || filter.state) && <button type="button" className="btn ghost sm" onClick={() => setFilter(EMPTY_USER_FILTER)}>გასუფთავება ✕</button>}
        </div>
      )}
      {res.loading && !res.data ? <Loading /> : res.error ? <Alert kind="err">{res.error}</Alert> : (
        <div className="card" style={{ padding: 8 }}>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>მომხმარებელი</th><th>როლი</th><th>მიმართულებები</th><th>რეპორტები</th><th>პროექტი</th><th>ექსპორტი / პერს.</th><th>სტატუსი</th><th>ბოლო შესვლა</th><th className="r">მოქმედებები</th></tr></thead>
              <tbody>
                {shown.map((u) => {
                  const locked = isProtectedSuperAdmin(u.email);
                  const role = normalizeRole(u.role);
                  return (
                    <tr key={u.id}>
                      <td><b>{u.full_name || "—"}</b><div className="small muted">{u.email}</div></td>
                      <td>{role === "super_admin" || locked ? <span className="pill" style={{ background: "var(--bl-red)", color: "var(--bl-warm)" }}>{ROLE_LABEL.super_admin}</span> : ROLE_LABEL[u.role] ?? u.role}</td>
                      <td>{role === "super_admin" || locked ? <span className="muted small">ყველა</span> : u.modules.length ? u.modules.map((m) => <span key={m} className="pill" style={{ marginRight: 4 }}>{MODULES.find((x) => x.key === m)?.name ?? MODULE_LABEL[m as keyof typeof MODULE_LABEL] ?? m}</span>) : <span className="muted small">არცერთი</span>}</td>
                      <td className="small">{role === "super_admin" || locked ? "ყველა" : <ReportsPopover user={u} />}</td>
                      <td className="small">{role === "super_admin" || locked || !u.project_scope?.length ? "ყველა" : u.project_scope.join(", ")}</td>
                      <td className="small" style={{ whiteSpace: "nowrap" }}>
                        <span className={`pill ${(role === "super_admin" || locked || u.can_export) ? "ok" : "off"}`} title="ექსპორტი (CSV / Excel)">{(role === "super_admin" || locked || u.can_export) ? "ექსპორტი" : "ექსპორტის გარეშე"}{!(role === "super_admin" || locked) && u.can_export && u.can_export_until ? ` · ${untilLabel(u.can_export_until)}` : ""}</span>{" "}
                        <span className={`pill ${(role === "super_admin" || locked || u.can_view_pii) ? "ok" : "off"}`} title="პერსონალური მონაცემი (ტელეფონი, ელ-ფოსტა, პ/ნ)">{(role === "super_admin" || locked || u.can_view_pii) ? "პერსონალური" : "დამალული"}{!(role === "super_admin" || locked) && u.can_view_pii && u.can_view_pii_until ? ` · ${untilLabel(u.can_view_pii_until)}` : ""}</span>
                      </td>
                      <td>{status(u)}</td>
                      <td className="small muted">{u.last_sign_in_at ? fmtDateTime(u.last_sign_in_at) : "არასდროს"}</td>
                      <td className="r" style={{ whiteSpace: "nowrap" }}>
                        <UserActionButtons
                          user={u}
                          actor={actor}
                          linking={linking === u.id}
                          onEdit={() => setEdit(u)}
                          onPassword={() => setPw(u)}
                          onLink={() => openLink(u)}
                          onResend={() => act(() => api.resend(u.id), `მოწვევა ხელახლა გაეგზავნა: ${u.email}`)}
                          onToggleActive={() => {
                            if (u.active && !confirm(`გავთიშო ${u.email}? ვეღარ შევა სისტემაში, სანამ ხელახლა არ ჩართავ. მონაცემები და უფლებები შენახული რჩება.`)) return;
                            act(() => api.updateUser(u.id, { active: !u.active }), u.active ? "მომხმარებელი გაითიშა" : "მომხმარებელი ჩაირთო");
                          }}
                          onView={() => setView(u)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {invite && <UserForm title="მომხმარებლის მოწვევა" actor={actor} onClose={() => setInvite(false)} onSave={async (v) => {
        if (v.mode === "create_with_password") {
          await api.createWithPassword({ ...v, role: v.role ?? "viewer", modules: v.modules ?? [], reports: v.reports ?? [], project_scope: v.project_scope ?? [], can_export: v.can_export ?? false, can_view_pii: v.can_view_pii ?? false, password: v.password ?? "" });
          setInvite(false);
          setIssued({ email: v.email, password: v.password, kind: "password" });
        } else {
          const created = await api.inviteByLink({ ...v, role: v.role ?? "viewer", modules: v.modules ?? [], reports: v.reports ?? [], project_scope: v.project_scope ?? [], can_export: v.can_export ?? false, can_view_pii: v.can_view_pii ?? false });
          if (!created?.invite_link) throw new Error("ბმული ვერ შეიქმნა");
          setInvite(false);
          setIssued({ email: v.email, link: created.invite_link, code: typeof created.code === "string" ? created.code : undefined, kind: "invite" });
        }
        res.reload();
      }} />}
      {edit && <UserForm title="წვდომის რედაქტირება" user={edit} actor={actor} onClose={() => setEdit(null)}
        onDelete={async () => { if (confirm(`წავშალო ${edit.email}?`)) { await api.deleteUser(edit.id); setEdit(null); res.reload(); } }}
        onSave={async (v) => {
          const patch: Record<string, unknown> = { full_name: v.full_name };
          if (v.role !== undefined) patch.role = v.role;
          if (v.modules !== undefined) patch.modules = v.modules;
          if (v.reports !== undefined) patch.reports = v.reports;
          if (v.project_scope !== undefined) patch.project_scope = v.project_scope;
          if (v.can_export !== undefined) patch.can_export = v.can_export;
          if (v.can_view_pii !== undefined) patch.can_view_pii = v.can_view_pii;
          if (v.can_export_until !== undefined) patch.can_export_until = v.can_export_until;
          if (v.can_view_pii_until !== undefined) patch.can_view_pii_until = v.can_view_pii_until;
          await api.updateUser(edit.id, patch);
          setEdit(null); setMsg({ kind: "ok", text: "შენახულია" }); res.reload();
        }} />}
      {pw && <PasswordForm user={pw} onClose={() => setPw(null)} onDone={() => { setPw(null); setMsg({ kind: "ok", text: `პაროლი დაყენდა: ${pw.email}` }); }} />}
      {issued && <IssuedBox {...issued} onClose={() => setIssued(null)} />}
      {view && <AccessView user={view} onClose={() => setView(null)} />}
    </div>
  );
}

type CreateMode = "invite_link" | "create_with_password";
type Issued = { email: string; link?: string; code?: string; password?: string; kind: "invite" | "recovery" | "password" };

type FormValue = {
  email: string; full_name: string;   role?: AppRole; modules?: string[]; reports?: string[];
  project_scope?: string[]; can_export?: boolean; can_view_pii?: boolean; can_export_until?: string | null; can_view_pii_until?: string | null;
  mode: CreateMode; password?: string;
};

export function UserActionButtons({ user, actor, linking, onEdit, onPassword, onLink, onResend, onToggleActive, onView }: {
  user: AdminUser;
  actor: AdminUsersActor | null;
  linking: boolean;
  onEdit: () => void;
  onPassword: () => void;
  onLink: () => void;
  onResend: () => void;
  onToggleActive: () => void;
  onView?: () => void;
}) {
  const ui = actor ? adminUserRowControls(actor, user) : null;
  const linkTitle = ui && !ui.link.allow ? ui.link.error : !ui ? ADMIN_USER_MSG.forbidden : undefined;
  const resendTitle = ui && !ui.resend.allow ? ui.resend.error : !ui ? ADMIN_USER_MSG.forbidden : undefined;
  const passwordTitle = ui && !ui.password.allow ? ui.password.error : !ui ? ADMIN_USER_MSG.forbidden : undefined;
  const pending = !user.confirmed_at && !user.last_sign_in_at;
  const statusToggle = user.active ? ui?.deactivate : ui?.reactivate;
  return (
    <>
      <button className="btn sm" onClick={onEdit}>წვდომა</button>{" "}
      <details className="row-menu">
      <summary className="btn sm ghost" aria-label="სხვა მოქმედებები">⋯</summary>
      <div className="row-menu-list">
      {onView && <><button className="btn sm ghost" onClick={onView}>წვდომის ნახვა</button>{" "}</>}
      <span title={passwordTitle}>
        <button className="btn sm" disabled={!!passwordTitle} onClick={() => { if (!passwordTitle) onPassword(); }}>პაროლი</button>
      </span>{" "}
      <span title={linkTitle}>
        <button className="btn sm ghost" disabled={linking || !!linkTitle} onClick={() => { if (!linkTitle) onLink(); }}>{linking ? "…" : "ბმული"}</button>
      </span>{" "}
      {pending && <>
        <span title={resendTitle}>
          <button className="btn sm ghost" disabled={!!resendTitle} onClick={() => { if (!resendTitle) onResend(); }}>ხელახლა გაგზავნა</button>
        </span>{" "}
      </>}
      {statusToggle?.allow && <button className="btn sm ghost" onClick={onToggleActive}>{user.active ? "გათიშვა" : "ჩართვა"}</button>}
      </div>
      </details>
    </>
  );
}

export function UserForm({ title, user, actor, onClose, onSave, onDelete }: {
  title: string; user?: AdminUser; actor?: AdminUsersActor | null; onClose: () => void;
  onSave: (v: FormValue) => Promise<void>; onDelete?: () => Promise<void>;
}) {
  const locked = isProtectedSuperAdmin(user?.email);
  const owner = isProtectedCaller(actor);
  const controls = actor && user ? adminUserRowControls(actor, user) : null;
  const targetIsSuper = !!user && (locked || normalizeRole(user.role) === "super_admin");
  const governingOtherSuper = owner && !!user && !!actor && user.id !== actor.id;
  const hideRole = targetIsSuper && !governingOtherSuper;
  const lockPermissions = targetIsSuper && !owner;
  const roleLocked = !!user && !hideRole && (!controls || !controls.demote.allow);
  const roleNote = roleLocked && controls && !controls.demote.allow ? controls.demote.error : undefined;
  const deleteAllowed = !!controls?.delete.allow;
  const initialRole = locked ? "super_admin" : normalizeRole(user?.role ?? "viewer");
  const initial = defaultGrants(initialRole);
  const [email, setEmail] = useState(user?.email ?? "");
  const [name, setName] = useState(user?.full_name ?? "");
  const [role, setRole] = useState<AppRole>(initialRole);
  const [mods, setMods] = useState<string[]>(user ? user.modules : initial.modules);
  const [reports, setReports] = useState<string[]>(user?.reports ?? initial.reports);
  const [allProjects, setAllProjects] = useState(!user?.project_scope?.length);
  const [projects, setProjects] = useState<string[]>(user?.project_scope ?? []);
  const [canExportFlag, setCanExportFlag] = useState(user ? user.can_export : initial.can_export);
  const [canPii, setCanPii] = useState(user ? user.can_view_pii : initial.can_view_pii);
  const startExportDay = dayFromUntil(user?.can_export_until);
  const startPiiDay = dayFromUntil(user?.can_view_pii_until);
  const [exportDay, setExportDay] = useState(startExportDay);
  const [piiDay, setPiiDay] = useState(startPiiDay);
  const [templates, setTemplates] = useState<RoleTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [templateMsg, setTemplateMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<CreateMode>("invite_link");
  const [password, setPassword] = useState(genPassword);
  const [showPw, setShowPw] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const superRole = role === "super_admin" || locked;
  const withPassword = !user && mode === "create_with_password";

  useEffect(() => {
    if (lockPermissions) return;
    let live = true;
    api.roleTemplates().then((list) => { if (live) setTemplates(list); }).catch(() => { /* შაბლონები არასავალდებულოა */ });
    return () => { live = false; };
  }, [lockPermissions]);

  const applyTemplate = (id: string) => {
    setTemplateId(id);
    const t = templates.find((x) => String(x.id) === id);
    if (!t) return;
    if (!hideRole && !roleLocked) setRole(t.role);
    setMods(t.modules);
    setReports(t.reports);
    setAllProjects(!t.project_scope.length);
    setProjects(t.project_scope);
    setCanExportFlag(t.can_export);
    setCanPii(t.can_view_pii);
    setTemplateMsg(`შაბლონი „${t.name}“ ჩაისვა. შეამოწმე და შეინახე.`);
  };
  const saveTemplate = async () => {
    const name = prompt("შაბლონის სახელი (მაგ.: გაყიდვების მენეჯერი)");
    if (name === null) return;
    const draft = templateDraft(name, { role, modules: mods, reports, project_scope: allProjects ? [] : projects, can_export: canExportFlag, can_view_pii: canPii });
    if ("error" in draft) { setTemplateMsg(draft.error); return; }
    try {
      await api.saveRoleTemplate(draft);
      setTemplates(await api.roleTemplates());
      setTemplateMsg(`შაბლონი „${draft.name}“ შენახულია.`);
    } catch (e: any) { setTemplateMsg(e.message); }
  };
  const deleteTemplate = async () => {
    const t = templates.find((x) => String(x.id) === templateId);
    if (!t || !confirm(`წავშალო შაბლონი „${t.name}“? მომხმარებლების უფლებები არ შეიცვლება.`)) return;
    try {
      await api.deleteRoleTemplate(t.id);
      setTemplates(await api.roleTemplates());
      setTemplateId("");
      setTemplateMsg(`შაბლონი „${t.name}“ წაიშალა.`);
    } catch (e: any) { setTemplateMsg(e.message); }
  };

  const applyRole = (next: AppRole) => {
    setRole(next);
    if (user) return;
    const grant = defaultGrants(next);
    setMods(grant.modules);
    setReports(grant.reports);
    setCanExportFlag(grant.can_export);
    setCanPii(grant.can_view_pii);
    setAllProjects(true);
    setProjects([]);
  };

  const toggle = (list: string[], set: (v: string[]) => void, key: string, on: boolean) => set(on ? [...list, key] : list.filter((item) => item !== key));
  const setModule = (key: string, on: boolean) => {
    toggle(mods, setMods, key, on);
    if (!on && (key === "marketing" || key === "finance")) setReports(reports.filter((item) => REPORT_MODULE[item as ReportKey] !== key));
  };
  const setReport = (key: ReportKey, on: boolean) => {
    setReports(on ? [...reports, key] : reports.filter((item) => item !== key));
    const module = REPORT_MODULE[key];
    if (on && (module === "marketing" || module === "finance") && !mods.includes(module)) setMods([...mods, module]);
  };
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      if (withPassword) {
        const problem = passwordError(password);
        if (problem) { setErr(problem); return; }
      }
      await onSave({
        email, full_name: name,
        role: hideRole ? undefined : (superRole ? "super_admin" : role),
        modules: lockPermissions ? undefined : (superRole ? [...MODULE_KEYS] : mods),
        reports: lockPermissions ? undefined : (superRole ? [...REPORT_KEYS] : reports),
        project_scope: lockPermissions ? undefined : (superRole || allProjects ? [] : projects),
        can_export: lockPermissions ? undefined : (superRole ? true : canExportFlag),
        can_view_pii: lockPermissions ? undefined : (superRole ? true : canPii),
        can_export_until: lockPermissions || superRole ? undefined : !canExportFlag ? null : (user && exportDay === startExportDay ? undefined : untilFromDay(exportDay)),
        can_view_pii_until: lockPermissions || superRole ? undefined : !canPii ? null : (user && piiDay === startPiiDay ? undefined : untilFromDay(piiDay)),
        mode: user ? "invite_link" : mode,
        password: withPassword ? password : undefined,
      });
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const submitLabel = user ? "შენახვა" : withPassword ? "ანგარიშის შექმნა" : "ბმულის შექმნა";
  return (
    <Modal title={title} wide onClose={onClose} actions={<>
      {user && deleteAllowed && <button className="btn ghost" style={{ marginRight: "auto", color: "var(--bl-red)" }} onClick={() => onDelete?.().catch((e) => setErr(e.message))}>წაშლა</button>}
      <button className="btn" onClick={onClose}>გაუქმება</button>
      <button className="btn primary" disabled={busy || (!user && !email) || (withPassword && password.length < 8)} onClick={save}>{busy ? "…" : submitLabel}</button>
    </>}>
      <div className="stack">
        {err && <Alert kind="err">{err}</Alert>}
        {locked && <Alert>G.dvali@biograpi.ge სუპერ ადმინია — სრული წვდომა, ექსპორტი, პერსონალური მონაცემები და მომხმარებლების მართვა ვერ შეიზღუდება.</Alert>}
        {!user && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="seg" role="tablist" aria-label="შექმნის ხერხი">
              <button type="button" role="tab" aria-selected={mode === "invite_link"} className={mode === "invite_link" ? "on" : ""} onClick={() => setMode("invite_link")}>მოწვევის ბმულით</button>
              <button type="button" role="tab" aria-selected={mode === "create_with_password"} className={mode === "create_with_password" ? "on" : ""} onClick={() => setMode("create_with_password")}>დროებითი პაროლით</button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              {withPassword
                ? "ანგარიში მაშინვე იქმნება დადასტურებული ელ-ფოსტით. პაროლი გადაეცი უსაფრთხო არხით — შესვლა ფოსტის სერვერს არ ელოდება."
                : "ბმული და კოდი ელ-ფოსტით არ იგზავნება. გაუგზავნე WhatsApp-ით. მოქმედებს შეზღუდული დროით — მესენჯერის გადახედვა ტოკენს აღარ ხარჯავს. მომხმარებელი დააჭერს „დადასტურებას“ ან შეიყვანს კოდს და შემდეგ დააყენებს პაროლს."}
            </p>
          </div>
        )}
        <label className="field">ელ-ფოსტა<input className="input" type="email" value={email} disabled={!!user} onChange={(e) => setEmail(e.target.value)} placeholder="name@biograpi.ge" /></label>
        {withPassword && (
          <label className="field">დროებითი პაროლი <span className="hint">მინიმუმ 8 სიმბოლო</span>
            <div className="row">
              <input className="input" style={{ flex: 1 }} type={showPw ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button className="btn sm" type="button" onClick={() => setShowPw(!showPw)}>{showPw ? "დამალვა" : "ჩვენება"}</button>
              <button className="btn sm" type="button" onClick={() => setPassword(genPassword())}>გენერირება</button>
            </div>
          </label>
        )}
        <label className="field">სახელი და გვარი<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        {!hideRole && <label className="field">როლი
          <select className="input" value={role} disabled={roleLocked} title={roleNote} onChange={(e) => applyRole(e.target.value as AppRole)}>
            {owner && <option value="super_admin">სუპერ ადმინი — ყველა მიმართულება, რეპორტი და მომხმარებლების მართვა</option>}
            <option value="executive">აღმასრულებელი — ტოგლებით, მომხმარებლების მართვის გარეშე</option>
            <option value="department_head">დეპარტამენტის ხელმძღვანელი — თავისი მიმართულება და რეპორტები</option>
            <option value="viewer">დამკვირვებელი — ნახვა, ექსპორტისა და პერსონალური მონაცემის გარეშე</option>
          </select>
          {roleNote && <span className="small muted">{roleNote}</span>}
        </label>}

        {!lockPermissions && <div className="perm-block">
          {!superRole && <div className="stack" style={{ gap: 6 }}>
            <h4>შაბლონი</h4>
            <div className="row">
              <select className="input" style={{ flex: 1, minWidth: 200 }} value={templateId} onChange={(e) => applyTemplate(e.target.value)} aria-label="როლის შაბლონი">
                <option value="">{templates.length ? "აირჩიე შაბლონი…" : "შაბლონი ჯერ არ არის"}</option>
                {templates.map((t) => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
              </select>
              <button className="btn sm" type="button" onClick={saveTemplate}>შაბლონად შენახვა</button>
              {templateId && <button className="btn sm ghost" type="button" onClick={deleteTemplate}>შაბლონის წაშლა</button>}
            </div>
            {templateMsg && <span className="small muted">{templateMsg}</span>}
          </div>}
          <h4>მიმართულებები</h4>
          <div className="row">
            {MODULE_KEYS.map((key) => (
              <label key={key} className="check">
                <input type="checkbox" disabled={superRole} checked={superRole || mods.includes(key)} onChange={(e) => setModule(key, e.target.checked)} />
                {MODULE_LABEL[key]}{MODULES.find((item) => item.key === key && !item.enabled) ? <span className="muted small"> (მალე)</span> : null}
              </label>
            ))}
          </div>
          <h4>რეპორტები</h4>
          {(["sales", "marketing", "finance"] as const).map((moduleKey) => {
            const keys = REPORT_KEYS.filter((key) => REPORT_MODULE[key] === moduleKey);
            if (!keys.length) return null;
            return (
              <div key={moduleKey} className="stack" style={{ gap: 6 }}>
                <span className="small muted">{MODULE_LABEL[moduleKey]}</span>
                <div className="row">
                  {keys.map((key) => (
                    <label key={key} className="check">
                      <input type="checkbox" disabled={superRole} checked={superRole || reports.includes(key)} onChange={(e) => setReport(key, e.target.checked)} />
                      {REPORT_LABEL[key]}
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
          <h4>პროექტები</h4>
          <label className="check"><input type="checkbox" disabled={superRole} checked={superRole || allProjects} onChange={(e) => { setAllProjects(e.target.checked); if (e.target.checked) setProjects([]); }} />ყველა პროექტი</label>
          {!superRole && !allProjects && <div className="row">
            {PROJECTS.map((project) => (
              <label key={project} className="check">
                <input type="checkbox" checked={projects.includes(project)} onChange={(e) => toggle(projects, setProjects, project, e.target.checked)} />
                {project}
              </label>
            ))}
          </div>}
          <h4>ქმედებები და პერსონალური მონაცემები</h4>
          <div className="row">
            <label className="check"><input type="checkbox" disabled={superRole} checked={superRole || canExportFlag} onChange={(e) => setCanExportFlag(e.target.checked)} />ექსპორტი (CSV / Excel)</label>
            <label className="check"><input type="checkbox" disabled={superRole} checked={superRole || canPii} onChange={(e) => setCanPii(e.target.checked)} />პერსონალური მონაცემები (სახელი და პირადი ნომერი)</label>
          </div>
          {!superRole && (canExportFlag || canPii) && <div className="row">
            {canExportFlag && <label className="field" style={{ margin: 0 }}>ექსპორტი მოქმედებს <span className="hint">ცარიელი — უვადოდ</span>
              <input className="input" type="date" min={todayTbilisi()} value={exportDay} onChange={(e) => setExportDay(e.target.value)} />
            </label>}
            {canPii && <label className="field" style={{ margin: 0 }}>პერსონალური მოქმედებს <span className="hint">ცარიელი — უვადოდ</span>
              <input className="input" type="date" min={todayTbilisi()} value={piiDay} onChange={(e) => setPiiDay(e.target.value)} />
            </label>}
          </div>}
          <p className="small muted" style={{ margin: 0 }}>პერსონალური მონაცემის გარეშე სახელი და პირადი ნომერი იფარება. თარიღის მითითებისას უფლება იმ დღის ბოლოს ავტომატურად ითიშება. სუპერ ადმინს ეს შეზღუდვა არ ეხება.</p>
        </div>}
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

function IssuedBox({ email, link, code, password, kind, onClose }: Issued & { onClose: () => void }) {
  const [copied, setCopied] = useState<"link" | "code" | "password" | null>(null);
  const [copyErr, setCopyErr] = useState<string | null>(null);
  const copy = async (text: string, which: "link" | "code" | "password") => {
    setCopyErr(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
    } catch {
      setCopied(null);
      setCopyErr("ვერ დაკოპირდა — მონიშნე ტექსტი ხელით");
    }
  };
  const title = kind === "password" ? "ანგარიში შეიქმნა" : kind === "recovery" ? "აღდგენის ბმული და კოდი" : "მოწვევის ბმული და კოდი";
  const note = kind === "password"
    ? `${email} — ანგარიში დადასტურებულია. დროებითი პაროლი გადაეცი უსაფრთხო არხით.`
    : `${email} — გაუგზავნე ბმული და კოდი WhatsApp-ით. ორივე შეზღუდული დროით მოქმედებს. მომხმარებელი დააჭერს „დადასტურებას“ ან შეიყვანს კოდს და შემდეგ დააყენებს პაროლს.`;
  return (
    <Modal title={title} onClose={onClose} actions={<button className="btn primary" onClick={onClose}>დახურვა</button>}>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>{note}</p>
        {copyErr && <Alert kind="err">{copyErr}</Alert>}
        {link && (
          <div className="copy-box">
            <input className="input" readOnly value={link} aria-label="მოწვევის ბმული" onFocus={(e) => e.currentTarget.select()} />
            <button className="btn sm" type="button" onClick={() => copy(link, "link")}>{copied === "link" ? "დაკოპირდა" : "ბმულის კოპირება"}</button>
          </div>
        )}
        {code && (
          <div className="copy-box">
            <input className="input otp-input" readOnly value={code} aria-label="კოდი" onFocus={(e) => e.currentTarget.select()} />
            <button className="btn sm" type="button" onClick={() => copy(code, "code")}>{copied === "code" ? "დაკოპირდა" : "კოდის კოპირება"}</button>
          </div>
        )}
        {password && (
          <div className="copy-box">
            <input className="input" readOnly value={password} aria-label="დროებითი პაროლი" onFocus={(e) => e.currentTarget.select()} />
            <button className="btn sm" type="button" onClick={() => copy(password, "password")}>{copied === "password" ? "დაკოპირდა" : "პაროლის კოპირება"}</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** „X / 16“ — დაჭერით ჩანს, რომელი რეპორტებია ჩართული. */
function ReportsPopover({ user }: { user: AdminUser }) {
  const on = visibleReports(user);
  return (
    <details className="row-menu">
      <summary className="small" style={{ cursor: "pointer" }} title="ჩართული რეპორტები">{on.length} / {REPORT_KEYS.length}</summary>
      <div className="row-menu-list" style={{ minWidth: 220 }}>
        {on.length ? on.map((k) => <div key={k} className="small">{REPORT_LABEL[k]}</div>) : <div className="small muted">არცერთი</div>}
      </div>
    </details>
  );
}

/** რას ხედავს მომხმარებელი რეალურად (როლის, მიმართულების, რეპორტის და პროექტის წესებით). მხოლოდ ჩვენებაა. */
export function AccessView({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const a = accessSummary(user);
  return (
    <Modal title={`რეალური წვდომა: ${user.full_name || user.email}`} onClose={onClose} actions={<button className="btn" onClick={onClose}>დახურვა</button>}>
      {a.disabled ? <p className="empty">მომხმარებელი გათიშულია: სისტემაში ვერ შედის და არაფერი უჩანს.</p> : (
        <div className="stack" style={{ gap: 10 }}>
          <div className="small"><b>როლი:</b> {a.role}{a.full ? " · ყველაფერი, მომხმარებლების მართვის ჩათვლით" : ""}</div>
          <div className="small"><b>პროექტები:</b> {a.projects}</div>
          <div className="small"><b>ექსპორტი:</b> {a.canExport ? "კი" : "არა"} · <b>პერსონალური მონაცემი:</b> {a.canViewPii ? "ჩანს" : "დამალულია"}</div>
          {a.modules.length === 0 ? <p className="small muted">არცერთი მიმართულება.</p> : a.modules.map((m) => (
            <div key={m.key}>
              <b>{m.label}</b>
              <div className="small muted">{m.reports.length ? m.reports.join(" · ") : "მიმართულება ჩანს, ცალკე რეპორტი არ არის ჩართული"}</div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
