// მომხმარებლების მართვა — მხოლოდ სუპერ ადმინისთვის.
// action: list | invite | resend | update | set_password | delete
import { adminClient, callerProfile, corsHeaders, json } from "../_shared/common.ts";
import {
  canManageUsers,
  cleanModules,
  cleanProjects,
  cleanReports,
  defaultGrants,
  isProtectedSuperAdmin,
  normalizeRole,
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = adminClient();
  const me = await callerProfile(req, admin);
  if (!canManageUsers(me)) return json({ error: "წვდომა აკრძალულია (საჭიროა სუპერ ადმინის უფლება)" }, 403);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = body.action as string;
  const siteUrl = (body.redirect_to as string) || Deno.env.get("SITE_URL") || "";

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
        const email = String(body.email ?? "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "არასწორი ელ-ფოსტა" }, 400);
        const role = isProtectedSuperAdmin(email) ? "super_admin" : normalizeRole(body.role);
        const access = grants(role, body);
        const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
          redirectTo: siteUrl || undefined,
          data: { full_name: body.full_name ?? "" },
        });
        if (error) throw error;
        await admin.from("profiles").upsert({
          id: data.user.id,
          email,
          full_name: body.full_name ?? "",
          role,
          ...access,
          active: true,
          updated_at: new Date().toISOString(),
        });
        return json({ ok: true, id: data.user.id });
      }

      case "resend": {
        const { data: u, error: e1 } = await admin.auth.admin.getUserById(body.user_id);
        if (e1 || !u?.user?.email) throw e1 ?? new Error("მომხმარებელი ვერ მოიძებნა");
        if (u.user.email_confirmed_at || u.user.last_sign_in_at) {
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
        if (isProtectedSuperAdmin(current.email)) {
          const nextRole = body.role === undefined ? current.role : normalizeRole(body.role);
          const turnsOff = body.active === false;
          const narrows = body.modules !== undefined || body.reports !== undefined || body.project_scope !== undefined || body.can_export === false || body.can_view_pii === false;
          if (nextRole !== "super_admin" || turnsOff || narrows) {
            return json({ error: "ამ ანგარიშს სუპერ ადმინის სრული წვდომა ვერ მოეხსნება" }, 400);
          }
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
        if (pw.length < 8) return json({ error: "პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს" }, 400);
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
