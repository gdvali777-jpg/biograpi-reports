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
        createUser: async () => ({ data: { user: { id: "created", email: "new@biograpi.ge" } }, error: null }),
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
});
