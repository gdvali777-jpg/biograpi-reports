// მომხმარებლების მართვა — მხოლოდ ადმინისთვის.
// action: list | invite | resend | update | set_password | delete
import { adminClient, callerProfile, corsHeaders, json } from "../_shared/common.ts";

const VALID_MODULES = ["sales", "marketing", "finance"];

function cleanModules(m: unknown): string[] {
  return Array.isArray(m) ? [...new Set(m.filter((x) => VALID_MODULES.includes(String(x))).map(String))] : [];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = adminClient();
  const me = await callerProfile(req, admin);
  if (!me || me.role !== "admin") return json({ error: "წვდომა აკრძალულია (საჭიროა ადმინის უფლება)" }, 403);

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
              role: p.role ?? "user",
              modules: p.modules ?? [],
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
        const role = body.role === "admin" ? "admin" : "user";
        const modules = cleanModules(body.modules);
        const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
          redirectTo: siteUrl || undefined,
          data: { full_name: body.full_name ?? "" },
        });
        if (error) throw error;
        await admin.from("profiles").upsert({
          id: data.user.id, email, full_name: body.full_name ?? "", role, modules, active: true,
          updated_at: new Date().toISOString(),
        });
        return json({ ok: true, id: data.user.id });
      }

      case "resend": {
        const { data: u, error: e1 } = await admin.auth.admin.getUserById(body.user_id);
        if (e1 || !u?.user?.email) throw e1 ?? new Error("მომხმარებელი ვერ მოიძებნა");
        if (u.user.email_confirmed_at || u.user.last_sign_in_at) {
          // უკვე დადასტურებულია — ვუგზავნით პაროლის აღდგენის ბმულს
          const { error } = await admin.auth.resetPasswordForEmail(u.user.email, { redirectTo: siteUrl || undefined });
          if (error) throw error;
          return json({ ok: true, kind: "recovery" });
        }
        const { error } = await admin.auth.admin.inviteUserByEmail(u.user.email, { redirectTo: siteUrl || undefined });
        if (error) throw error;
        return json({ ok: true, kind: "invite" });
      }

      case "update": {
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (body.full_name !== undefined) patch.full_name = String(body.full_name);
        if (body.role !== undefined) patch.role = body.role === "admin" ? "admin" : "user";
        if (body.modules !== undefined) patch.modules = cleanModules(body.modules);
        if (body.active !== undefined) patch.active = !!body.active;
        if (body.user_id === me.id && (patch.role === "user" || patch.active === false)) {
          return json({ error: "საკუთარ თავს ადმინის უფლებას ან წვდომას ვერ ჩამოართმევთ" }, 400);
        }
        const { error } = await admin.from("profiles").update(patch).eq("id", body.user_id);
        if (error) throw error;
        if (body.active !== undefined) {
          await admin.auth.admin.updateUserById(body.user_id, { ban_duration: body.active ? "none" : "876000h" });
        }
        return json({ ok: true });
      }

      case "set_password": {
        const pw = String(body.password ?? "");
        if (pw.length < 8) return json({ error: "პაროლი მინიმუმ 8 სიმბოლო უნდა იყოს" }, 400);
        const { error } = await admin.auth.admin.updateUserById(body.user_id, { password: pw, email_confirm: true });
        if (error) throw error;
        return json({ ok: true });
      }

      case "delete": {
        if (body.user_id === me.id) return json({ error: "საკუთარ თავს ვერ წაშლით" }, 400);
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
