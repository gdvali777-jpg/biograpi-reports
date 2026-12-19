import { describe, expect, it } from "vitest";
import { handleAdminUsers, type AdminUsersCaller } from "../../supabase/functions/admin-users/handler";
import { ADMIN_USER_MSG } from "./domain";

type Row = Record<string, any>;

function createAdmin(profiles: Row[], users: Row[]) {
  const calls = {
    upsert: [] as Row[],
    update: [] as Row[],
    invite: [] as { email: string; options?: unknown }[],
    generateLink: [] as { email: string; type: string }[],
    deleteUser: [] as string[],
    createUser: [] as string[],
    audit: [] as Row[],
  };
  const from = () => {
    let filtered = profiles;
    return {
      select() { filtered = profiles; return this; },
      eq(column: string, value: unknown) {
        filtered = profiles.filter((row) => String(row[column] ?? "") === String(value ?? ""));
        return this;
      },
      limit() { return Promise.resolve({ data: filtered, error: null }); },
      range() { return Promise.resolve({ data: profiles, error: null }); },
      maybeSingle() { return Promise.resolve({ data: filtered[0] ?? null, error: null }); },
      upsert(payload: Row) { calls.upsert.push(payload); return Promise.resolve({ error: null }); },
      insert(payload: Row) { calls.audit.push(payload); return Promise.resolve({ error: null }); },
      update(payload: Row) { return { eq() { calls.update.push(payload); return Promise.resolve({ error: null }); } }; },
    };
  };
  const admin = {
    from,
    auth: {
      resetPasswordForEmail: async () => ({ error: null }),
      admin: {
        getUserById: async (id: string) => {
          const user = users.find((row) => row.id === id);
          if (!user) return { data: { user: null }, error: { status: 404, message: "User not found" } };
          return { data: { user }, error: null };
        },
        listUsers: async () => ({ data: { users }, error: null }),
        inviteUserByEmail: async (email: string, options?: unknown) => {
          calls.invite.push({ email, options });
          const user = users.find((row) => (row.email ?? "").toLowerCase() === email.toLowerCase()) ?? { id: "created", email };
          return { data: { user }, error: null };
        },
        generateLink: async (input: { email: string; type: string }) => {
          calls.generateLink.push({ email: input.email, type: input.type });
          return {
            data: {
              user: users.find((row) => (row.email ?? "").toLowerCase() === input.email.toLowerCase()) ?? { id: "created", email: input.email },
              properties: { hashed_token: "hashed-token", email_otp: "654321" },
            },
            error: null,
          };
        },
        createUser: async (input: { email: string }) => {
          calls.createUser.push(input.email);
          return { data: { user: { id: "created", email: input.email } }, error: null };
        },
        updateUserById: async () => ({ error: null }),
        deleteUser: async (id: string) => { calls.deleteUser.push(id); return { error: null }; },
      },
    },
  };
  return { admin, calls };
}

const other: AdminUsersCaller = {
  id: "sa-other",
  email: "nino.super@biograpi.ge",
  auth_email: "nino.super@biograpi.ge",
  role: "super_admin",
  active: true,
};

async function post(admin: ReturnType<typeof createAdmin>["admin"], caller: AdminUsersCaller, body: Record<string, unknown>) {
  const response = await handleAdminUsers(new Request("https://reports.biograpi.ge/fn", {
    method: "POST",
    body: JSON.stringify(body),
  }), { admin, caller, siteUrlEnv: "https://reports.biograpi.ge" });
  return { status: response.status, body: await response.json() };
}

describe("admin-users ჰენდლერი არსებულ ანგარიშს არ გადააწერს", () => {
  it("invite არსებულ დამკვირვებელს სუპერ ადმინად არ წერს", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "viewer-1", email: "viewer@biograpi.ge", role: "viewer", active: true }],
      [{ id: "viewer-1", email: "viewer@biograpi.ge" }],
    );
    const result = await post(admin, other, { action: "invite", email: "viewer@biograpi.ge", role: "super_admin", full_name: "ახალი როლი" });
    expect(result.status).toBe(200);
    expect(calls.invite.map((call) => call.email)).toEqual(["viewer@biograpi.ge"]);
    expect(calls.upsert).toEqual([]);
    expect(calls.update).toEqual([]);
  });

  it("invite_link როლის გარეშე საკუთარ სუპერ ადმინს არ ჩამოუწევს", async () => {
    const self: AdminUsersCaller = {
      id: "sa-self",
      email: "nino.super@biograpi.ge",
      auth_email: "nino.super@biograpi.ge",
      role: "super_admin",
      active: true,
    };
    const { admin, calls } = createAdmin(
      [{ id: "sa-self", email: "nino.super@biograpi.ge", role: "super_admin", active: true }],
      [{ id: "sa-self", email: "nino.super@biograpi.ge", email_confirmed_at: "2026-01-01" }],
    );
    const result = await post(admin, self, { action: "invite_link", email: "nino.super@biograpi.ge" });
    expect(result.status).toBe(200);
    expect(result.body.invite_link).toContain("token_hash=");
    expect(calls.generateLink).toEqual([{ email: "nino.super@biograpi.ge", type: "recovery" }]);
    expect(calls.upsert).toEqual([]);
    expect(calls.update).toEqual([]);
  });

  it("პროფილის g.dvali და სხვა Auth ელ-ფოსტა არ იწერება თავიდან და ბმული სხვას არ ეძლევა", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "owner", email: "G.dvali@biograpi.ge", role: "viewer", active: true }],
      [{ id: "owner", email: "other.login@biograpi.ge" }],
    );
    const invited = await post(admin, other, { action: "invite", email: "g.dvali@biograpi.ge", role: "super_admin" });
    const linked = await post(admin, other, { action: "invite_link", email: "G.dvali@biograpi.ge" });
    expect(invited.status).toBe(403);
    expect(invited.body.error).toBe(ADMIN_USER_MSG.superLink);
    expect(linked.status).toBe(403);
    expect(linked.body.error).toBe(ADMIN_USER_MSG.superLink);
    expect(calls.upsert).toEqual([]);
    expect(calls.update).toEqual([]);
    expect(calls.invite).toEqual([]);
    expect(calls.generateLink).toEqual([]);
  });

  it("resend არსებულ ანგარიშზე პროფილს არ ეხება", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "viewer-1", email: "viewer@biograpi.ge", role: "viewer", active: true }],
      [{ id: "viewer-1", email: "viewer@biograpi.ge" }],
    );
    const result = await post(admin, other, { action: "resend", user_id: "viewer-1" });
    expect(result.status).toBe(200);
    expect(result.body.kind).toBe("invite");
    expect(calls.invite.map((call) => call.email)).toEqual(["viewer@biograpi.ge"]);
    expect(calls.upsert).toEqual([]);
    expect(calls.update).toEqual([]);
  });

  it("ახალ ელ-ფოსტაზე invite კვლავ ქმნის პროფილს", async () => {
    const { admin, calls } = createAdmin([], []);
    const result = await post(admin, other, { action: "invite", email: "new.viewer@biograpi.ge", role: "viewer", full_name: "ახალი" });
    expect(result.status).toBe(200);
    expect(calls.upsert).toHaveLength(1);
    expect(calls.upsert[0]).toMatchObject({ email: "new.viewer@biograpi.ge", role: "viewer", active: true, full_name: "ახალი" });
  });

  it("profiles.email-ით მოჩვენებული მფლობელი სხვა სუპერ ადმინს ვერ შლის, Auth-ის მფლობელი კი შლის", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "sa-2", email: "ana.super@biograpi.ge", role: "super_admin", active: true }],
      [{ id: "sa-2", email: "ana.super@biograpi.ge" }],
    );
    const spoof: AdminUsersCaller = {
      id: "spoof",
      email: "g.dvali@biograpi.ge",
      auth_email: "attacker@biograpi.ge",
      role: "super_admin",
      active: true,
    };
    const owner: AdminUsersCaller = {
      id: "owner",
      email: "not-the-owner@biograpi.ge",
      auth_email: "G.DVALI@biograpi.ge",
      role: "viewer",
      active: true,
    };
    const denied = await post(admin, spoof, { action: "delete", user_id: "sa-2" });
    expect(denied.status).toBe(403);
    expect(denied.body.error).toBe(ADMIN_USER_MSG.otherSuper);
    expect(calls.deleteUser).toEqual([]);
    const allowed = await post(admin, owner, { action: "delete", user_id: "sa-2" });
    expect(allowed.status).toBe(200);
    expect(calls.deleteUser).toEqual(["sa-2"]);
  });

  it("create_with_password არსებულ დაცულ ელ-ფოსტაზე არაფერს წერს", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "owner", email: "g.dvali@biograpi.ge", role: "viewer", active: true }],
      [{ id: "owner", email: "other.login@biograpi.ge" }],
    );
    const result = await post(admin, other, {
      action: "create_with_password",
      email: "G.dvali@biograpi.ge",
      role: "viewer",
      password: "temporary-pass",
      full_name: "ასლი",
    });
    expect(result.status).toBe(400);
    expect(result.body.error).toBe(ADMIN_USER_MSG.emailTaken);
    expect(calls.createUser).toEqual([]);
    expect(calls.upsert).toEqual([]);
    expect(calls.update).toEqual([]);
  });

  it("ახალ სუპერ ადმინს და დაცულ ელ-ფოსტას მხოლოდ მთავარი სუპერ ადმინი ქმნის", async () => {
    const owner: AdminUsersCaller = {
      id: "owner",
      email: "staff@biograpi.ge",
      auth_email: "g.dvali@biograpi.ge",
      role: "super_admin",
      active: true,
    };
    const fresh = () => createAdmin([], []);
    const deniedRole = fresh();
    const roleResult = await post(deniedRole.admin, other, {
      action: "invite",
      email: "new.admin@biograpi.ge",
      role: "super_admin",
      full_name: "ახალი",
    });
    expect(roleResult.status).toBe(403);
    expect(roleResult.body.error).toBe(ADMIN_USER_MSG.grantSuper);
    expect(deniedRole.calls.invite).toEqual([]);
    expect(deniedRole.calls.upsert).toEqual([]);

    const deniedLink = fresh();
    const linkResult = await post(deniedLink.admin, other, {
      action: "invite_link",
      email: "new.admin@biograpi.ge",
      role: "admin",
    });
    expect(linkResult.status).toBe(403);
    expect(linkResult.body.error).toBe(ADMIN_USER_MSG.grantSuper);
    expect(deniedLink.calls.generateLink).toEqual([]);
    expect(deniedLink.calls.upsert).toEqual([]);

    const deniedOwnerEmail = fresh();
    const emailResult = await post(deniedOwnerEmail.admin, other, {
      action: "create_with_password",
      email: "g.dvali@biograpi.ge",
      role: "viewer",
      password: "temporary-pass",
    });
    expect(emailResult.status).toBe(403);
    expect(emailResult.body.error).toBe(ADMIN_USER_MSG.grantSuper);
    expect(deniedOwnerEmail.calls.createUser).toEqual([]);
    expect(deniedOwnerEmail.calls.upsert).toEqual([]);

    const allowed = fresh();
    const created = await post(allowed.admin, owner, {
      action: "create_with_password",
      email: "g.dvali@biograpi.ge",
      role: "viewer",
      password: "temporary-pass",
      full_name: "მფლობელი",
    });
    expect(created.status).toBe(200);
    expect(allowed.calls.createUser).toEqual(["g.dvali@biograpi.ge"]);
    expect(allowed.calls.upsert[0]).toMatchObject({ email: "g.dvali@biograpi.ge", role: "super_admin" });
  });

  it("სუპერ ადმინის ჩართვა და უფლებების შეცვლა მხოლოდ მთავარ სუპერ ადმინს შეუძლია", async () => {
    const owner: AdminUsersCaller = {
      id: "owner",
      email: "staff@biograpi.ge",
      auth_email: "g.dvali@biograpi.ge",
      role: "super_admin",
      active: true,
    };
    const { admin, calls } = createAdmin(
      [
        { id: "sa-2", email: "ana.super@biograpi.ge", role: "super_admin", active: false },
        { id: "legacy", email: "legacy.admin@biograpi.ge", role: "admin", active: true },
      ],
      [
        { id: "sa-2", email: "ana.super@biograpi.ge" },
        { id: "legacy", email: "legacy.admin@biograpi.ge" },
      ],
    );
    const turnedOn = await post(admin, other, { action: "update", user_id: "sa-2", active: true });
    expect(turnedOn.status).toBe(403);
    expect(turnedOn.body.error).toBe(ADMIN_USER_MSG.reactivateSuper);
    const modules = await post(admin, other, { action: "update", user_id: "legacy", modules: ["sales"], can_export: false });
    expect(modules.status).toBe(403);
    expect(modules.body.error).toBe(ADMIN_USER_MSG.editSuperPermissions);
    expect(calls.update).toEqual([]);

    const allowedOn = await post(admin, owner, { action: "update", user_id: "sa-2", active: true });
    expect(allowedOn.status).toBe(200);
    const allowedModules = await post(admin, owner, { action: "update", user_id: "legacy", reports: ["overview"] });
    expect(allowedModules.status).toBe(200);
    expect(calls.update.map((patch) => ({ active: patch.active, reports: patch.reports }))).toEqual([
      { active: true, reports: undefined },
      { active: undefined, reports: ["overview"] },
    ]);
  });
});

describe("admin-users: ადმინის ქმედებების ჟურნალი", () => {
  it("update writes only the changed fields, before and after", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "viewer-1", email: "viewer@biograpi.ge", role: "viewer", active: true, can_export: false, modules: ["sales"] }],
      [{ id: "viewer-1", email: "viewer@biograpi.ge" }],
    );
    const res = await post(admin, other, { action: "update", user_id: "viewer-1", can_export: true, modules: ["sales"] });
    expect(res.status).toBe(200);
    expect(calls.audit).toHaveLength(1);
    expect(calls.audit[0]).toMatchObject({ action: "update", actor_id: "sa-other", target_id: "viewer-1", before: { can_export: false }, after: { can_export: true } });
  });
  it("disabling is logged as deactivate", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "viewer-1", email: "viewer@biograpi.ge", role: "viewer", active: true }],
      [{ id: "viewer-1", email: "viewer@biograpi.ge" }],
    );
    await post(admin, other, { action: "update", user_id: "viewer-1", active: false });
    expect(calls.audit[0]).toMatchObject({ action: "deactivate", before: { active: true }, after: { active: false } });
  });
  it("never writes the password", async () => {
    const { admin, calls } = createAdmin(
      [{ id: "viewer-1", email: "viewer@biograpi.ge", role: "viewer", active: true }],
      [{ id: "viewer-1", email: "viewer@biograpi.ge" }],
    );
    const res = await post(admin, other, { action: "set_password", user_id: "00000000-0000-4000-8000-000000000001", password: "Secret-Pass-123!" });
    expect(JSON.stringify(calls.audit)).not.toContain("Secret-Pass-123!");
    expect(res.status).toBeGreaterThanOrEqual(200);
  });
  it("a failing audit write does not stop the action", async () => {
    const { admin } = createAdmin(
      [{ id: "viewer-1", email: "viewer@biograpi.ge", role: "viewer", active: true }],
      [{ id: "viewer-1", email: "viewer@biograpi.ge" }],
    );
    const broken = { ...admin, from: (t: string) => (t === "admin_audit" ? { insert: () => { throw new Error("down"); } } : admin.from()) };
    const res = await post(broken as any, other, { action: "update", user_id: "viewer-1", full_name: "ახალი" });
    expect(res.status).toBe(200);
  });
});

describe("admin-users: დროებითი ექსპორტი / პერსონალური", () => {
  const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
  const viewer = () => createAdmin(
    [{ id: "viewer-1", email: "viewer@biograpi.ge", role: "viewer", active: true, can_export: false, can_view_pii: false, modules: ["sales"] }],
    [{ id: "viewer-1", email: "viewer@biograpi.ge" }],
  );
  it("stores the end date with the grant and logs it", async () => {
    const { admin, calls } = viewer();
    const res = await post(admin, other, { action: "update", user_id: "viewer-1", can_export: true, can_export_until: future });
    expect(res.status).toBe(200);
    expect(calls.update[0]).toMatchObject({ can_export: true, can_export_until: new Date(future).toISOString() });
    expect(calls.audit[0]).toMatchObject({ after: { can_export: true, can_export_until: new Date(future).toISOString() } });
  });
  it("refuses a date in the past or more than a year ahead", async () => {
    const { admin, calls } = viewer();
    const past = await post(admin, other, { action: "update", user_id: "viewer-1", can_view_pii: true, can_view_pii_until: "2020-01-01T00:00:00Z" });
    expect(past.status).toBe(400);
    const far = await post(admin, other, { action: "update", user_id: "viewer-1", can_view_pii: true, can_view_pii_until: new Date(Date.now() + 400 * 86_400_000).toISOString() });
    expect(far.status).toBe(400);
    expect(calls.update).toHaveLength(0);
  });
  it("turning the grant off clears its end date", async () => {
    const { admin, calls } = viewer();
    await post(admin, other, { action: "update", user_id: "viewer-1", can_export: false, can_export_until: future });
    expect(calls.update[0]).toMatchObject({ can_export: false, can_export_until: null });
  });
  it("a new invite can carry a temporary grant", async () => {
    const { admin, calls } = createAdmin([], []);
    const res = await post(admin, other, { action: "invite_link", email: "temp@biograpi.ge", role: "viewer", can_export: true, can_export_until: future });
    expect(res.status).toBe(200);
    expect(calls.upsert[0]).toMatchObject({ can_export: true, can_export_until: new Date(future).toISOString(), can_view_pii_until: null });
  });
});
