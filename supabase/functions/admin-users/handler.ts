// admin-users-ის მოთხოვნა. Deno-ს არ ეხება — ტესტი ამ ფუნქციას მოკ-კლიენტით იძახებს.
// არსებულ ანგარიშზე invite / invite_link / resend მხოლოდ ბმულს გზავნის. როლს, უფლებას, ელ-ფოსტას და active-ს არ ცვლის.
import {
  authLinkFromGenerateData,
  authLinkKind,
  resolveAuthLinkSite,
  cleanModules,
  cleanProjects,
  cleanReports,
  defaultGrants,
  isValidEmail,
  normalizeRole,
  passwordError,
  parseGrantUntil,
  roleForNewUser,
  type AppRole,
} from "../_shared/domain.ts";
import { ADMIN_USER_MSG, authorizeAdminUserAction, isProtectedAccount, type AdminUsersActor, type AdminUsersDecision } from "./authz.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-sync-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

export type AdminUsersCaller = {
  id: string;
  email?: string | null;
  role?: string | null;
  active?: boolean | null;
  auth_email?: string | null;
};

function grants(role: AppRole, body: any) {
  const base = defaultGrants(role);
  return {
    modules: body.modules === undefined ? base.modules : cleanModules(body.modules),
    reports: body.reports === undefined ? base.reports : cleanReports(body.reports),
    project_scope: body.project_scope === undefined ? [] : cleanProjects(body.project_scope),
    can_export: body.can_export === undefined ? base.can_export : !!body.can_export,
    can_view_pii: body.can_view_pii === undefined ? base.can_view_pii : !!body.can_view_pii,
  };
}

/** დროებითი ექსპორტი/პერსონალური: ვადა მხოლოდ ჩართულ უფლებაზე ინახება. */
function readUntil(body: any, flagOn: boolean, key: "can_export_until" | "can_view_pii_until"): { ok: true; value: string | null } | { ok: false; error: string } {
  if (!flagOn) return { ok: true, value: null };
  return parseGrantUntil(body[key]);
}

function fullNameOf(body: any): string {
  return String(body.full_name ?? "");
}

function mapAuthError(message: string): string {
  const low = message.toLowerCase();
  if (low.includes("already") && (low.includes("registered") || low.includes("exists"))) return "ეს ელ-ფოსტა უკვე რეგისტრირებულია";
  return message;
}

function publicUser(user: any, extra: Record<string, unknown> = {}) {
  return {
    id: user?.id,
    email: user?.email ?? extra.email,
    full_name: extra.full_name ?? user?.user_metadata?.full_name ?? "",
    ...extra,
  };
}

function reject(decision: AdminUsersDecision): Response | null {
  if (decision.allow) return null;
  return json({ error: decision.error }, decision.status);
}

type Account = {
  id: string;
  authEmail: string | null;
  profileEmail: string | null;
  role: string | null;
  profile: any;
  authUser: any;
};

function isUserNotFound(error: { status?: number; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (Number(error.status) === 404) return true;
  return String(error.message ?? "").toLowerCase().includes("not found");
}

function toActor(me: AdminUsersCaller): AdminUsersActor {
  return {
    id: me.id,
    email: me.auth_email ?? null,
    profileEmail: me.email ?? null,
    role: me.role ?? null,
    active: me.active ?? true,
  };
}

/** ადმინის ქმედების ჟურნალი (public.admin_audit, append-only). ჩაწერის შეცდომა ქმედებას არ აჩერებს. პაროლი/ბმული/კოდი არ იწერება. */
export const AUDIT_FIELDS = ["full_name", "role", "modules", "reports", "project_scope", "can_export", "can_view_pii", "active", "can_export_until", "can_view_pii_until"] as const;
export function auditPick(row: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!row) return null;
  const out: Record<string, unknown> = {};
  for (const k of AUDIT_FIELDS) if (row[k] !== undefined) out[k] = row[k];
  return out;
}
async function audit(admin: any, actor: AdminUsersActor, action: string, target: { id?: string | null; email?: string | null }, before: unknown = null, after: unknown = null) {
  try {
    const res = await admin.from("admin_audit").insert({
      actor_id: actor.id ?? null,
      actor_email: actor.email ?? actor.profileEmail ?? null,
      action,
      target_id: target.id ?? null,
      target_email: target.email ?? null,
      before: before ?? null,
      after: after ?? null,
    });
    if (res?.error) console.error("admin_audit", res.error.message ?? res.error);
  } catch (e) {
    console.error("admin_audit", (e as Error)?.message ?? e);
  }
}

function toTarget(account: Account) {
  return {
    id: account.id,
    email: account.authEmail,
    profileEmail: account.profileEmail,
    role: account.role,
    exists: true as const,
  };
}

async function loadAccount(admin: any, userId: string): Promise<Account | null> {
  const id = String(userId ?? "");
  const authRes = await admin.auth.admin.getUserById(id);
  const authUser = authRes.data?.user ?? null;
  if (authRes.error && !authUser && !isUserNotFound(authRes.error)) throw authRes.error;
  const { data: profile, error: profileError } = await admin.from("profiles").select("*").eq("id", id).maybeSingle();
  if (profileError) throw profileError;
  if (!authUser && !profile) return null;
  return {
    id: authUser?.id ?? profile.id,
    authEmail: authUser?.email ?? null,
    profileEmail: profile?.email ?? null,
    role: profile?.role ?? null,
    profile: profile ?? null,
    authUser,
  };
}

async function requireAuthAccount(admin: any, userId: unknown): Promise<Account> {
  const account = await loadAccount(admin, String(userId ?? ""));
  if (!account?.authUser?.email) throw new Error("მომხმარებელი ვერ მოიძებნა");
  return account;
}

async function findProfileByEmail(admin: any, email: string) {
  const want = email.trim().toLowerCase();
  const { data: exact, error } = await admin.from("profiles").select("id,email,role").eq("email", want).limit(5);
  if (error) throw error;
  const hit = (exact ?? []).find((row: { email?: string | null }) => (row.email ?? "").trim().toLowerCase() === want);
  if (hit) return hit;
  for (let from = 0; from < 10000; from += 1000) {
    const page = await admin.from("profiles").select("id,email,role").range(from, from + 999);
    if (page.error) throw page.error;
    const rows = page.data ?? [];
    const mixed = rows.find((row: { email?: string | null }) => (row.email ?? "").trim().toLowerCase() === want);
    if (mixed) return mixed;
    if (rows.length < 1000) return null;
  }
  return null;
}

async function findAuthUserByEmail(admin: any, email: string) {
  const want = email.trim().toLowerCase();
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const users = data?.users ?? [];
    const hit = users.find((user: { email?: string | null }) => (user.email ?? "").trim().toLowerCase() === want);
    if (hit) return hit;
    if (users.length < 200) return null;
  }
  return null;
}

/** კლიენტის ელ-ფოსტა მხოლოდ საძებნი გასაღებია. დაბრუნებული ანგარიშის ელ-ფოსტა Auth/profiles-იდანაა. */
async function findAccountByEmail(admin: any, email: string): Promise<Account | null> {
  const want = email.trim().toLowerCase();
  if (!want) return null;
  const profile = await findProfileByEmail(admin, want);
  if (profile) {
    const authRes = await admin.auth.admin.getUserById(profile.id);
    const authUser = authRes.data?.user ?? null;
    if (authRes.error && !authUser && !isUserNotFound(authRes.error)) throw authRes.error;
    return {
      id: profile.id,
      authEmail: authUser?.email ?? null,
      profileEmail: profile.email ?? null,
      role: profile.role ?? null,
      profile: null,
      authUser,
    };
  }
  const authUser = await findAuthUserByEmail(admin, want);
  if (!authUser) return null;
  const { data: byId, error } = await admin.from("profiles").select("*").eq("id", authUser.id).maybeSingle();
  if (error) throw error;
  return {
    id: authUser.id,
    authEmail: authUser.email ?? null,
    profileEmail: byId?.email ?? null,
    role: byId?.role ?? null,
    profile: byId ?? null,
    authUser,
  };
}

async function generateAuthLink(admin: any, input: { type: "invite" | "recovery"; email: string; redirectTo: string; fullName?: string }) {
  const options: Record<string, unknown> = {};
  if (input.redirectTo) options.redirectTo = input.redirectTo;
  if (input.type === "invite" && input.fullName) options.data = { full_name: input.fullName };
  const { data, error } = await admin.auth.admin.generateLink({
    type: input.type,
    email: input.email,
    options,
  });
  if (error || !data) throw new Error(mapAuthError(error?.message ?? "ბმული ვერ შეიქმნა"));
  const issued = authLinkFromGenerateData(data, { type: input.type, email: input.email, site: input.redirectTo });
  return { user: data.user, invite_link: issued.invite_link, code: issued.code };
}

async function upsertProfile(admin: any, userId: string, email: string, fullName: string, role: AppRole, access: ReturnType<typeof grants> & { can_export_until?: string | null; can_view_pii_until?: string | null }) {
  const { error } = await admin.from("profiles").upsert({
    id: userId,
    email,
    full_name: fullName,
    role,
    ...access,
    active: true,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

function readNewUser(body: any, actor: AdminUsersActor) {
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!isValidEmail(email)) return { ok: false as const, error: "არასწორი ელ-ფოსტა", status: 400 };
  const decided = roleForNewUser({
    email,
    requestedRole: body.role,
    callerEmail: actor.email,
    callerRole: actor.role,
  });
  if ("error" in decided) return { ok: false as const, error: decided.error, status: 403 };
  const base = grants(decided.role, body);
  const exportUntil = readUntil(body, base.can_export, "can_export_until");
  if (!exportUntil.ok) return { ok: false as const, error: exportUntil.error, status: 400 };
  const piiUntil = readUntil(body, base.can_view_pii, "can_view_pii_until");
  if (!piiUntil.ok) return { ok: false as const, error: piiUntil.error, status: 400 };
  const access = { ...base, can_export_until: exportUntil.value, can_view_pii_until: piiUntil.value };
  return { ok: true as const, email, role: decided.role, fullName: fullNameOf(body), access };
}

export async function handleAdminUsers(req: Request, deps: {
  admin: any;
  caller: AdminUsersCaller | null;
  siteUrlEnv?: string | null;
}): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = deps.admin;
  if (!deps.caller) return json({ error: ADMIN_USER_MSG.noAccess }, 403);
  const actor = toActor(deps.caller);
  const gate = reject(authorizeAdminUserAction({ action: "list", actor }));
  if (gate) return gate;

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = body.action as string;
  const siteUrl = resolveAuthLinkSite(body.redirect_to, deps.siteUrlEnv);

  try {
    switch (action) {
      case "list": {
        const users: any[] = [];
        for (let page = 1; page < 50; page++) {
          const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
          if (error) throw error;
          users.push(...data.users);
          if (data.users.length < 200) break;
        }
        const { data: profiles } = await admin.from("profiles").select("*");
        const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
        return json({
          users: users.map((u) => {
            const p: any = byId.get(u.id) ?? {};
            return {
              id: u.id,
              email: u.email,
              full_name: p.full_name ?? "",
              role: p.role ?? "viewer",
              modules: p.modules ?? [],
              reports: p.reports ?? [],
              project_scope: p.project_scope ?? [],
              can_export: p.can_export ?? false,
              can_view_pii: p.can_view_pii ?? false,
              can_export_until: p.can_export_until ?? null,
              can_view_pii_until: p.can_view_pii_until ?? null,
              active: p.active ?? true,
              invited_at: u.invited_at,
              confirmed_at: u.email_confirmed_at ?? u.confirmed_at,
              last_sign_in_at: u.last_sign_in_at,
              created_at: u.created_at,
            };
          }).sort((a, b) => (a.email ?? "").localeCompare(b.email ?? "")),
        });
      }

      case "invite": {
        const email = String(body.email ?? "").trim().toLowerCase();
        if (!isValidEmail(email)) return json({ error: "არასწორი ელ-ფოსტა" }, 400);
        const existing = await findAccountByEmail(admin, email);
        if (existing) {
          const blocked = reject(authorizeAdminUserAction({
            action: "invite",
            actor,
            target: toTarget(existing),
          }));
          if (blocked) return blocked;
          if (!existing.authEmail) return json({ error: "მომხმარებელი ვერ მოიძებნა" }, 404);
          const { data, error } = await admin.auth.admin.inviteUserByEmail(existing.authEmail, {
            redirectTo: siteUrl || undefined,
          });
          if (error) throw new Error(mapAuthError(error.message ?? String(error)));
          await audit(admin, actor, "invite_resent", { id: data.user.id, email: existing.authEmail });
          return json({ ok: true, id: data.user.id, user: publicUser(data.user, { email: existing.authEmail, role: existing.role }) });
        }
        const blocked = reject(authorizeAdminUserAction({
          action: "invite",
          actor,
          target: { email, exists: false },
          requestedRole: body.role,
        }));
        if (blocked) return blocked;
        const draft = readNewUser(body, actor);
        if (!draft.ok) return json({ error: draft.error }, draft.status);
        const { data, error } = await admin.auth.admin.inviteUserByEmail(draft.email, {
          redirectTo: siteUrl || undefined,
          data: { full_name: draft.fullName },
        });
        if (error) throw new Error(mapAuthError(error.message ?? String(error)));
        await upsertProfile(admin, data.user.id, draft.email, draft.fullName, draft.role, draft.access);
        await audit(admin, actor, "invite", { id: data.user.id, email: draft.email }, null, { full_name: draft.fullName, role: draft.role, ...draft.access });
        return json({ ok: true, id: data.user.id, user: publicUser(data.user, { email: draft.email, full_name: draft.fullName, role: draft.role }) });
      }

      case "invite_link": {
        if (body.user_id) {
          const account = await requireAuthAccount(admin, body.user_id);
          const blocked = reject(authorizeAdminUserAction({
            action: "invite_link",
            actor,
            target: toTarget(account),
          }));
          if (blocked) return blocked;
          const kind = authLinkKind(account.authUser);
          const issued = await generateAuthLink(admin, {
            type: kind,
            email: account.authUser.email,
            redirectTo: siteUrl,
            fullName: String(account.authUser.user_metadata?.full_name ?? ""),
          });
          await audit(admin, actor, kind === "recovery" ? "recovery_link" : "invite_link", { id: account.id, email: account.authUser.email });
          return json({ user: publicUser(issued.user, { email: account.authUser.email }), invite_link: issued.invite_link, code: issued.code, kind });
        }
        const email = String(body.email ?? "").trim().toLowerCase();
        if (!isValidEmail(email)) return json({ error: "არასწორი ელ-ფოსტა" }, 400);
        const existing = await findAccountByEmail(admin, email);
        if (existing) {
          const blocked = reject(authorizeAdminUserAction({ action: "invite_link", actor, target: toTarget(existing) }));
          if (blocked) return blocked;
          if (!existing.authUser?.email) throw new Error("მომხმარებელი ვერ მოიძებნა");
          const kind = authLinkKind(existing.authUser);
          const issued = await generateAuthLink(admin, {
            type: kind,
            email: existing.authUser.email,
            redirectTo: siteUrl,
            fullName: String(existing.authUser.user_metadata?.full_name ?? ""),
          });
          await audit(admin, actor, kind === "recovery" ? "recovery_link" : "invite_link", { id: existing.id, email: existing.authUser.email });
          return json({ user: publicUser(issued.user, { email: existing.authUser.email }), invite_link: issued.invite_link, code: issued.code, kind });
        }
        const blocked = reject(authorizeAdminUserAction({
          action: "invite_link",
          actor,
          target: { email, exists: false },
          requestedRole: body.role,
        }));
        if (blocked) return blocked;
        const draft = readNewUser(body, actor);
        if (!draft.ok) return json({ error: draft.error }, draft.status);
        const issued = await generateAuthLink(admin, { type: "invite", email: draft.email, redirectTo: siteUrl, fullName: draft.fullName });
        await upsertProfile(admin, issued.user.id, draft.email, draft.fullName, draft.role, draft.access);
        await audit(admin, actor, "invite_link", { id: issued.user.id, email: draft.email }, null, { full_name: draft.fullName, role: draft.role, ...draft.access });
        return json({
          user: publicUser(issued.user, { email: draft.email, full_name: draft.fullName, role: draft.role, ...draft.access }),
          invite_link: issued.invite_link,
          code: issued.code,
          kind: "invite",
        });
      }

      case "create_with_password": {
        const email = String(body.email ?? "").trim().toLowerCase();
        if (!isValidEmail(email)) return json({ error: "არასწორი ელ-ფოსტა" }, 400);
        const existing = await findAccountByEmail(admin, email);
        if (existing) return json({ error: ADMIN_USER_MSG.emailTaken }, 400);
        const blocked = reject(authorizeAdminUserAction({
          action: "create_with_password",
          actor,
          target: { email, exists: false },
          requestedRole: body.role,
        }));
        if (blocked) return blocked;
        const draft = readNewUser(body, actor);
        if (!draft.ok) return json({ error: draft.error }, draft.status);
        const pwErr = passwordError(String(body.password ?? ""));
        if (pwErr) return json({ error: pwErr }, 400);
        const { data, error } = await admin.auth.admin.createUser({
          email: draft.email,
          password: String(body.password),
          email_confirm: true,
          user_metadata: { full_name: draft.fullName },
        });
        if (error) return json({ error: mapAuthError(error.message ?? String(error)) }, /already|registered|exists/i.test(error.message ?? "") ? 400 : 500);
        await upsertProfile(admin, data.user.id, draft.email, draft.fullName, draft.role, draft.access);
        await audit(admin, actor, "create_with_password", { id: data.user.id, email: draft.email }, null, { full_name: draft.fullName, role: draft.role, ...draft.access });
        return json({ user: publicUser(data.user, { email: draft.email, full_name: draft.fullName, role: draft.role, ...draft.access }) });
      }

      case "resend": {
        const account = await requireAuthAccount(admin, body.user_id);
        const blocked = reject(authorizeAdminUserAction({
          action: "resend",
          actor,
          target: toTarget(account),
        }));
        if (blocked) return blocked;
        const kind = authLinkKind(account.authUser);
        if (body.delivery === "link") {
          const issued = await generateAuthLink(admin, {
            type: kind,
            email: account.authUser.email,
            redirectTo: siteUrl,
            fullName: String(account.authUser.user_metadata?.full_name ?? ""),
          });
          await audit(admin, actor, kind === "recovery" ? "recovery_link" : "invite_link", { id: account.id, email: account.authUser.email });
          return json({ ok: true, kind, invite_link: issued.invite_link, code: issued.code, user: publicUser(issued.user, { email: account.authUser.email }) });
        }
        if (kind === "recovery") {
          const { error } = await admin.auth.resetPasswordForEmail(account.authUser.email, { redirectTo: siteUrl || undefined });
          if (error) throw error;
          await audit(admin, actor, "recovery_resent", { id: account.id, email: account.authUser.email });
          return json({ ok: true, kind: "recovery" });
        }
        const { error } = await admin.auth.admin.inviteUserByEmail(account.authUser.email, { redirectTo: siteUrl || undefined });
        if (error) throw error;
        await audit(admin, actor, "invite_resent", { id: account.id, email: account.authUser.email });
        return json({ ok: true, kind: "invite" });
      }

      case "update": {
        const account = await loadAccount(admin, String(body.user_id ?? ""));
        if (!account?.profile) return json({ error: "მომხმარებელი ვერ მოიძებნა" }, 404);
        const blocked = reject(authorizeAdminUserAction({
          action: "update",
          actor,
          target: toTarget(account),
          patch: body,
        }));
        if (blocked) return blocked;
        const current = account.profile;
        const role = body.role === undefined ? normalizeRole(current.role) : normalizeRole(body.role);
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (body.full_name !== undefined) patch.full_name = String(body.full_name);
        if (body.role !== undefined) patch.role = role;
        if (body.modules !== undefined) patch.modules = cleanModules(body.modules);
        if (body.reports !== undefined) patch.reports = cleanReports(body.reports);
        if (body.project_scope !== undefined) patch.project_scope = cleanProjects(body.project_scope);
        if (body.can_export !== undefined) patch.can_export = !!body.can_export;
        if (body.can_view_pii !== undefined) patch.can_view_pii = !!body.can_view_pii;
        if (body.can_export !== undefined || body.can_export_until !== undefined) {
          const on = body.can_export !== undefined ? !!body.can_export : !!current.can_export;
          const until = readUntil(body, on, "can_export_until");
          if (!until.ok) return json({ error: until.error }, 400);
          if (!on || body.can_export_until !== undefined) patch.can_export_until = until.value;
        }
        if (body.can_view_pii !== undefined || body.can_view_pii_until !== undefined) {
          const on = body.can_view_pii !== undefined ? !!body.can_view_pii : !!current.can_view_pii;
          const until = readUntil(body, on, "can_view_pii_until");
          if (!until.ok) return json({ error: until.error }, 400);
          if (!on || body.can_view_pii_until !== undefined) patch.can_view_pii_until = until.value;
        }
        if (body.active !== undefined) patch.active = !!body.active;
        const { error } = await admin.from("profiles").update(patch).eq("id", body.user_id);
        if (error) throw error;
        if (body.active !== undefined && !isProtectedAccount(account)) {
          await admin.auth.admin.updateUserById(body.user_id, { ban_duration: body.active ? "none" : "876000h" });
        }
        const before = auditPick(current);
        const after = auditPick(patch);
        const changedKeys = Object.keys(after ?? {}).filter((k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null));
        if (changedKeys.length) {
          const pickKeys = (o: Record<string, unknown> | null) => Object.fromEntries(changedKeys.map((k) => [k, o?.[k] ?? null]));
          const kind = changedKeys.length === 1 && changedKeys[0] === "active" ? (patch.active ? "reactivate" : "deactivate") : "update";
          await audit(admin, actor, kind, { id: account.id, email: account.authUser?.email ?? current.email }, pickKeys(before), pickKeys(after));
        }
        return json({ ok: true });
      }

      case "set_password": {
        const userId = String(body.user_id ?? "");
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
          return json({ error: "არასწორი მომხმარებელი" }, 400);
        }
        const pw = String(body.password ?? "");
        const pwErr = passwordError(pw);
        if (pwErr) return json({ error: pwErr }, 400);
        const account = await loadAccount(admin, userId);
        if (!account?.profile) return json({ error: "მომხმარებელი ვერ მოიძებნა" }, 404);
        const blocked = reject(authorizeAdminUserAction({
          action: "set_password",
          actor,
          target: toTarget(account),
        }));
        if (blocked) return blocked;
        const { error } = await admin.auth.admin.updateUserById(userId, { password: pw, email_confirm: true });
        if (error) throw error;
        await audit(admin, actor, "set_password", { id: userId, email: account.authUser?.email ?? account.profile?.email });
        return json({ ok: true });
      }

      case "delete": {
        const account = await loadAccount(admin, String(body.user_id ?? ""));
        const target = account
          ? toTarget(account)
          : { id: String(body.user_id ?? ""), email: null, profileEmail: null, role: null, exists: true as const };
        const blocked = reject(authorizeAdminUserAction({ action: "delete", actor, target }));
        if (blocked) return blocked;
        const { error } = await admin.auth.admin.deleteUser(body.user_id);
        if (error) throw error;
        await audit(admin, actor, "delete", { id: String(body.user_id ?? ""), email: account?.authUser?.email ?? account?.profile?.email ?? null }, auditPick(account?.profile ?? null), null);
        return json({ ok: true });
      }

      default:
        return json({ error: ADMIN_USER_MSG.unknown }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 500);
  }
}
