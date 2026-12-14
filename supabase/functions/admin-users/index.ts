// მომხმარებლების მართვა — მხოლოდ სუპერ ადმინისთვის.
// action: list | invite | invite_link | create_with_password | resend | update | set_password | delete
// invite / resend ელ-ფოსტას აგზავნის (SMTP). invite_link და create_with_password SMTP-ს არ ეხება.
import { adminClient, callerProfile, corsHeaders, json } from "../_shared/common.ts";
import {
  authLinkFromGenerateData,
  authLinkKind,
  resolveAuthLinkSite,
  canManageUsers,
  cleanModules,
  cleanProjects,
  cleanReports,
  defaultGrants,
  isProtectedSuperAdmin,
  isValidEmail,
  normalizeRole,
  passwordError,
  protectedSuperAdminUpdateNarrows,
  roleForNewUser,
  type AppRole,
} from "../_shared/domain.ts";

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

/** generateLink ელ-ფოსტას არ აგზავნის. ბმული hashed_token-ით იგება, რომ /auth/v1/verify გადახედვამ ტოკენი არ დაწვას. */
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

async function upsertProfile(admin: any, userId: string, email: string, fullName: string, role: AppRole, access: ReturnType<typeof grants>) {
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

function readNewUser(body: any, me: { email?: string | null; role?: string | null }) {
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!isValidEmail(email)) return { ok: false as const, error: "არასწორი ელ-ფოსტა", status: 400 };
  const decided = roleForNewUser({ email, requestedRole: body.role, callerEmail: me.email, callerRole: me.role });
  if ("error" in decided) return { ok: false as const, error: decided.error, status: 403 };
  return { ok: true as const, email, role: decided.role, fullName: fullNameOf(body), access: grants(decided.role, body) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = adminClient();
  const me = await callerProfile(req, admin);
  if (!canManageUsers(me)) return json({ error: "წვდომა აკრძალულია (საჭიროა სუპერ ადმინის უფლება)" }, 403);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = body.action as string;
  const siteUrl = resolveAuthLinkSite(body.redirect_to, Deno.env.get("SITE_URL"));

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
        const draft = readNewUser(body, me);
        if (!draft.ok) return json({ error: draft.error }, draft.status);
        const { data, error } = await admin.auth.admin.inviteUserByEmail(draft.email, {
          redirectTo: siteUrl || undefined,
          data: { full_name: draft.fullName },
        });
        if (error) throw new Error(mapAuthError(error.message ?? String(error)));
        await upsertProfile(admin, data.user.id, draft.email, draft.fullName, draft.role, draft.access);
        return json({ ok: true, id: data.user.id, user: publicUser(data.user, { email: draft.email, full_name: draft.fullName, role: draft.role }) });
      }

      case "invite_link": {
        if (body.user_id) {
          const { data: u, error: e1 } = await admin.auth.admin.getUserById(String(body.user_id));
          if (e1 || !u?.user?.email) throw e1 ?? new Error("მომხმარებელი ვერ მოიძებნა");
          const kind = authLinkKind(u.user);
          const issued = await generateAuthLink(admin, {
            type: kind,
            email: u.user.email,
            redirectTo: siteUrl,
            fullName: String(u.user.user_metadata?.full_name ?? ""),
          });
          return json({ user: publicUser(issued.user, { email: u.user.email }), invite_link: issued.invite_link, code: issued.code, kind });
        }
        const draft = readNewUser(body, me);
        if (!draft.ok) return json({ error: draft.error }, draft.status);
        const issued = await generateAuthLink(admin, { type: "invite", email: draft.email, redirectTo: siteUrl, fullName: draft.fullName });
        await upsertProfile(admin, issued.user.id, draft.email, draft.fullName, draft.role, draft.access);
        return json({
          user: publicUser(issued.user, { email: draft.email, full_name: draft.fullName, role: draft.role, ...draft.access }),
          invite_link: issued.invite_link,
          code: issued.code,
          kind: "invite",
        });
      }

      case "create_with_password": {
        const draft = readNewUser(body, me);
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
        return json({ user: publicUser(data.user, { email: draft.email, full_name: draft.fullName, role: draft.role, ...draft.access }) });
      }

      case "resend": {
        const { data: u, error: e1 } = await admin.auth.admin.getUserById(body.user_id);
        if (e1 || !u?.user?.email) throw e1 ?? new Error("მომხმარებელი ვერ მოიძებნა");
        const kind = authLinkKind(u.user);
        // delivery=link — SMTP-ის გარეშე, იგივე ბმული რაც invite_link არსებულ მომხმარებელზე.
        if (body.delivery === "link") {
          const issued = await generateAuthLink(admin, {
            type: kind,
            email: u.user.email,
            redirectTo: siteUrl,
            fullName: String(u.user.user_metadata?.full_name ?? ""),
          });
          return json({ ok: true, kind, invite_link: issued.invite_link, code: issued.code, user: publicUser(issued.user, { email: u.user.email }) });
        }
        if (kind === "recovery") {
          const { error } = await admin.auth.resetPasswordForEmail(u.user.email, { redirectTo: siteUrl || undefined });
          if (error) throw error;
          return json({ ok: true, kind: "recovery" });
        }
        const { error } = await admin.auth.admin.inviteUserByEmail(u.user.email, { redirectTo: siteUrl || undefined });
        if (error) throw error;
        return json({ ok: true, kind: "invite" });
      }

      case "update": {
        const { data: current, error: readError } = await admin.from("profiles").select("*").eq("id", body.user_id).maybeSingle();
        if (readError) throw readError;
        if (!current) return json({ error: "მომხმარებელი ვერ მოიძებნა" }, 404);
        if (isProtectedSuperAdmin(current.email) && protectedSuperAdminUpdateNarrows(body)) {
          return json({ error: "ამ ანგარიშს სუპერ ადმინის სრული წვდომა ვერ მოეხსნება" }, 400);
        }
        const role = body.role === undefined ? normalizeRole(current.role) : normalizeRole(body.role);
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (body.full_name !== undefined) patch.full_name = String(body.full_name);
        if (body.role !== undefined) patch.role = role;
        if (body.modules !== undefined) patch.modules = cleanModules(body.modules);
        if (body.reports !== undefined) patch.reports = cleanReports(body.reports);
        if (body.project_scope !== undefined) patch.project_scope = cleanProjects(body.project_scope);
        if (body.can_export !== undefined) patch.can_export = !!body.can_export;
        if (body.can_view_pii !== undefined) patch.can_view_pii = !!body.can_view_pii;
        if (body.active !== undefined) patch.active = !!body.active;
        if (body.user_id === me.id && (patch.role && patch.role !== "super_admin" || patch.active === false)) {
          return json({ error: "საკუთარ თავს სუპერ ადმინის უფლებას ან წვდომას ვერ ჩამოართმევთ" }, 400);
        }
        const { error } = await admin.from("profiles").update(patch).eq("id", body.user_id);
        if (error) throw error;
        if (body.active !== undefined && !isProtectedSuperAdmin(current.email)) {
          await admin.auth.admin.updateUserById(body.user_id, { ban_duration: body.active ? "none" : "876000h" });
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
        const { data: target, error: readError } = await admin.from("profiles").select("id,email,role").eq("id", userId).maybeSingle();
        if (readError) throw readError;
        if (!target) return json({ error: "მომხმარებელი ვერ მოიძებნა" }, 404);
        if (isProtectedSuperAdmin(target.email) && me.id !== target.id) {
          return json({ error: "ამ ანგარიშის პაროლს მხოლოდ თავად შეცვლის" }, 403);
        }
        const targetIsSuper = normalizeRole(target.role) === "super_admin" || isProtectedSuperAdmin(target.email);
        if (targetIsSuper && me.id !== target.id && !isProtectedSuperAdmin(me.email)) {
          return json({ error: "სხვა სუპერ ადმინის პაროლს მხოლოდ დაცული სუპერ ადმინი შეცვლის" }, 403);
        }
        const { error } = await admin.auth.admin.updateUserById(userId, { password: pw, email_confirm: true });
        if (error) throw error;
        return json({ ok: true });
      }

      case "delete": {
        if (body.user_id === me.id) return json({ error: "საკუთარ თავს ვერ წაშლით" }, 400);
        const { data: current } = await admin.from("profiles").select("email").eq("id", body.user_id).maybeSingle();
        if (isProtectedSuperAdmin(current?.email)) return json({ error: "ამ ანგარიშის წაშლა შეუძლებელია" }, 400);
        const { error } = await admin.auth.admin.deleteUser(body.user_id);
        if (error) throw error;
        return json({ ok: true });
      }

      default:
        return json({ error: "უცნობი მოქმედება" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 500);
  }
});
