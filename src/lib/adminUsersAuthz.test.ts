import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ADMIN_USER_MSG,
  SUPER_ADMIN_EMAIL,
  authorizeAdminUserAction,
  isProtectedCaller,
  isProtectedSuperAdmin,
  type AdminUsersActor,
  type AdminUsersDecision,
  type AdminUsersTarget,
} from "./domain";

const allow = (): AdminUsersDecision => ({ allow: true });
const deny = (status: 400 | 403, error: string): AdminUsersDecision => ({ allow: false, status, error });

type Kind = "protected" | "super" | "admin" | "viewer" | "executive" | "department_head" | "legacy_user";
type TargetKind = "protected" | "super" | "super2" | "admin" | "viewer";
type Action =
  | "invite_link"
  | "resend"
  | "delete"
  | "demote"
  | "deactivate"
  | "activate"
  | "set_password"
  | "invite"
  | "create_with_password"
  | "rename"
  | "promote"
  | "permissions";

const PEOPLE: Record<Kind, { id: string; email: string; role: string }> = {
  protected: { id: "id-protected", email: "G.dvali@biograpi.ge", role: "super_admin" },
  super: { id: "id-super", email: "nino.super@biograpi.ge", role: "super_admin" },
  admin: { id: "id-admin", email: "legacy.admin@biograpi.ge", role: "admin" },
  viewer: { id: "id-viewer", email: "viewer@biograpi.ge", role: "viewer" },
  executive: { id: "id-exec", email: "exec@biograpi.ge", role: "executive" },
  department_head: { id: "id-head", email: "head@biograpi.ge", role: "department_head" },
  legacy_user: { id: "id-user", email: "legacy.user@biograpi.ge", role: "user" },
};

const TARGET_PEOPLE: Record<TargetKind, { id: string; email: string; role: string }> = {
  protected: PEOPLE.protected,
  super: PEOPLE.super,
  super2: { id: "id-super-2", email: "ana.super@biograpi.ge", role: "super_admin" },
  admin: PEOPLE.admin,
  viewer: PEOPLE.viewer,
};

const CALLERS: Kind[] = ["protected", "super", "admin", "viewer", "executive", "department_head", "legacy_user"];
const TARGETS: TargetKind[] = ["protected", "super", "super2", "admin", "viewer"];
const ACTIONS: Action[] = [
  "invite_link",
  "resend",
  "delete",
  "demote",
  "deactivate",
  "activate",
  "set_password",
  "invite",
  "create_with_password",
  "rename",
  "promote",
  "permissions",
];
const CREATE_ACTIONS: Action[] = ["invite", "invite_link", "create_with_password"];
const MANAGERS = new Set<Kind>(["protected", "super", "admin"]);

function actorOf(kind: Kind, active = true): AdminUsersActor {
  const person = PEOPLE[kind];
  return { id: person.id, email: person.email, profileEmail: person.email, role: person.role, active };
}

function targetOf(kind: TargetKind, exists = true): AdminUsersTarget {
  const person = TARGET_PEOPLE[kind];
  return { id: person.id, email: person.email, profileEmail: person.email, role: person.role, exists };
}

function run(action: Action, caller: Kind, target: TargetKind, exists = true): AdminUsersDecision {
  const actor = actorOf(caller);
  const tgt = targetOf(target, exists);
  if (action === "demote") return authorizeAdminUserAction({ action: "update", actor, target: tgt, patch: { role: "viewer" } });
  if (action === "deactivate") return authorizeAdminUserAction({ action: "update", actor, target: tgt, patch: { active: false } });
  if (action === "activate") return authorizeAdminUserAction({ action: "update", actor, target: tgt, patch: { active: true } });
  if (action === "rename") return authorizeAdminUserAction({ action: "update", actor, target: tgt, patch: { full_name: "სახელი" } });
  if (action === "promote") return authorizeAdminUserAction({ action: "update", actor, target: tgt, patch: { role: "super_admin" } });
  if (action === "permissions") return authorizeAdminUserAction({ action: "update", actor, target: tgt, patch: { modules: ["sales"], can_export: false } });
  return authorizeAdminUserAction({ action, actor, target: tgt, requestedRole: TARGET_PEOPLE[target].role });
}

function expected(action: Action, caller: Kind, target: TargetKind, exists = true): AdminUsersDecision {
  if (!MANAGERS.has(caller)) return deny(403, ADMIN_USER_MSG.noAccess);
  const same = PEOPLE[caller].id === TARGET_PEOPLE[target].id;
  const targetProtected = target === "protected";
  const targetSuper = target !== "viewer";
  const callerProtected = caller === "protected";

  if (!exists && (action === "invite" || action === "invite_link" || action === "create_with_password")) {
    if (targetSuper && !callerProtected) return deny(403, ADMIN_USER_MSG.grantSuper);
    return allow();
  }
  if (action === "create_with_password") return deny(400, ADMIN_USER_MSG.emailTaken);
  if (action === "invite_link" || action === "resend" || action === "invite") {
    if (exists && targetSuper && !same) return deny(403, ADMIN_USER_MSG.superLink);
    return allow();
  }
  if (action === "delete") {
    if (targetProtected) return deny(403, ADMIN_USER_MSG.protectedAccount);
    if (targetSuper && !(callerProtected && !same)) return deny(403, ADMIN_USER_MSG.otherSuper);
    if (same) return deny(400, ADMIN_USER_MSG.selfDelete);
    return allow();
  }
  if (action === "demote" || action === "deactivate") {
    if (targetProtected) return deny(403, ADMIN_USER_MSG.protectedAccount);
    if (targetSuper && !(callerProtected && !same)) return deny(403, ADMIN_USER_MSG.otherSuper);
    if (same) return deny(400, ADMIN_USER_MSG.selfDemote);
    return allow();
  }
  if (action === "promote") {
    if (!targetSuper && !callerProtected) return deny(403, ADMIN_USER_MSG.grantSuper);
    return allow();
  }
  if (action === "activate") {
    if (targetSuper && !callerProtected) return deny(403, ADMIN_USER_MSG.reactivateSuper);
    return allow();
  }
  if (action === "permissions") {
    if (targetSuper && !callerProtected) return deny(403, ADMIN_USER_MSG.editSuperPermissions);
    if (targetProtected) return deny(400, ADMIN_USER_MSG.protectedNarrow);
    return allow();
  }
  if (action === "set_password") {
    if (targetProtected && !same) return deny(403, ADMIN_USER_MSG.protectedPassword);
    if (targetSuper && !same && !callerProtected) return deny(403, ADMIN_USER_MSG.otherSuperPassword);
    return allow();
  }
  if (action === "rename") return allow();
  throw new Error(action);
}

describe("admin-users ავტორიზაციის მატრიცა", () => {
  it("შეტყობინებები ზუსტად ის ქართული ტექსტია, რასაც API აბრუნებს", () => {
    expect(ADMIN_USER_MSG.forbidden).toBe("ამ მომხმარებელზე ეს მოქმედება აკრძალულია");
    expect(ADMIN_USER_MSG.protectedAccount).toBe("მთავარი სუპერ ადმინის წაშლა ან როლის შეცვლა შეუძლებელია");
    expect(ADMIN_USER_MSG.superLink).toBe("სხვა სუპერ ადმინისთვის ბმულის გენერირება აკრძალულია");
    expect(ADMIN_USER_MSG.noAccess).toBe("წვდომა აკრძალულია (საჭიროა სუპერ ადმინის უფლება)");
    expect(ADMIN_USER_MSG.protectedPassword).toBe("ამ ანგარიშის პაროლს მხოლოდ თავად შეცვლის");
    expect(ADMIN_USER_MSG.otherSuperPassword).toBe("სხვა სუპერ ადმინის პაროლს მხოლოდ დაცული სუპერ ადმინი შეცვლის");
    expect(SUPER_ADMIN_EMAIL).toBe("g.dvali@biograpi.ge");
  });

  it("არსებული ანგარიში: 7 გამომძახებელი × 5 სამიზნე × 12 მოქმედება", () => {
    let count = 0;
    for (const action of ACTIONS) {
      for (const caller of CALLERS) {
        for (const target of TARGETS) {
          count += 1;
          const decision = run(action, caller, target, true);
          expect(decision, `${action} ${caller} -> ${target}`).toEqual(expected(action, caller, target, true));
        }
      }
    }
    expect(count).toBe(CALLERS.length * TARGETS.length * ACTIONS.length);
    expect(count).toBe(420);
  });

  it("ახალი ანგარიში: invite, invite_link და create_with_password არ ეხება არსებულ სუპერ ადმინს", () => {
    let count = 0;
    for (const action of CREATE_ACTIONS) {
      for (const caller of CALLERS) {
        for (const target of TARGETS) {
          count += 1;
          const decision = run(action, caller, target, false);
          expect(decision, `new ${action} ${caller} -> ${target}`).toEqual(expected(action, caller, target, false));
        }
      }
    }
    expect(count).toBe(CALLERS.length * TARGETS.length * CREATE_ACTIONS.length);
    expect(count).toBe(105);
  });

  it("list მხოლოდ მმართველ როლებს შეუძლია", () => {
    for (const caller of CALLERS) {
      const decision = authorizeAdminUserAction({ action: "list", actor: actorOf(caller) });
      expect(decision, caller).toEqual(MANAGERS.has(caller) ? allow() : deny(403, ADMIN_USER_MSG.noAccess));
    }
  });
});

describe("დაცული მისამართი და გამონაკლისები", () => {
  const other = actorOf("super");

  it("დაცული მისამართი მხოლოდ g.dvali@biograpi.ge-ა", () => {
    expect(SUPER_ADMIN_EMAIL).toBe("g.dvali@biograpi.ge");
    expect(isProtectedSuperAdmin("  G.DVALI@biograpi.ge ")).toBe(true);
    expect(isProtectedSuperAdmin("nino@biograpi.ge")).toBe(false);
    expect(isProtectedSuperAdmin("owner@biograpi.ge")).toBe(false);
  });

  it("გამომძახებელი დაცულია მხოლოდ Auth-ის ელ-ფოსტით, სამიზნე კი Auth-ით ან პროფილით", () => {
    const spoofedProfile: AdminUsersActor = {
      id: "spoof",
      email: "attacker@biograpi.ge",
      profileEmail: "g.dvali@biograpi.ge",
      role: "super_admin",
      active: true,
    };
    const realAuth: AdminUsersActor = {
      id: "owner",
      email: "  G.DVALI@biograpi.ge ",
      profileEmail: "other@biograpi.ge",
      role: "viewer",
      active: true,
    };
    const otherSa = targetOf("super2");
    const profileOnly: AdminUsersTarget = {
      id: "profile-only",
      email: "other.login@biograpi.ge",
      profileEmail: "G.dvali@biograpi.ge",
      role: "viewer",
      exists: true,
    };
    expect(isProtectedCaller(spoofedProfile)).toBe(false);
    expect(isProtectedCaller(realAuth)).toBe(true);
    expect(authorizeAdminUserAction({ action: "delete", actor: spoofedProfile, target: otherSa })).toEqual(deny(403, ADMIN_USER_MSG.otherSuper));
    expect(authorizeAdminUserAction({ action: "delete", actor: realAuth, target: otherSa })).toEqual(allow());
    expect(authorizeAdminUserAction({ action: "delete", actor: other, target: profileOnly })).toEqual(deny(403, ADMIN_USER_MSG.protectedAccount));
    expect(authorizeAdminUserAction({ action: "delete", actor: realAuth, target: profileOnly })).toEqual(deny(403, ADMIN_USER_MSG.protectedAccount));
  });

  it("დაცულობა Auth-ის ან პროფილის ელ-ფოსტიდან დგინდება, კლიენტის ველი არ არსებობს", () => {
    const byProfile: AdminUsersTarget = {
      id: "x",
      email: "other@biograpi.ge",
      profileEmail: "  G.dvali@biograpi.ge ",
      role: "viewer",
      exists: true,
    };
    const byAuth: AdminUsersTarget = {
      id: "y",
      email: "G.DVALI@BIOGRAPI.GE",
      profileEmail: "other@biograpi.ge",
      role: "viewer",
      exists: true,
    };
    expect(authorizeAdminUserAction({ action: "delete", actor: other, target: byProfile })).toEqual(deny(403, ADMIN_USER_MSG.protectedAccount));
    expect(authorizeAdminUserAction({ action: "invite_link", actor: other, target: byAuth })).toEqual(deny(403, ADMIN_USER_MSG.superLink));
    expect(authorizeAdminUserAction({ action: "update", actor: other, target: byAuth, patch: { role: "viewer" } })).toEqual(deny(403, ADMIN_USER_MSG.protectedAccount));
  });

  it("დაცულ ანგარიშზე როლის ნაცვლად admin-ის ჩაწერა ჩამოწევა არ არის, ციფრი და გათიშვა კი აკრძალულია", () => {
    const target = targetOf("protected");
    expect(authorizeAdminUserAction({ action: "update", actor: other, target, patch: { role: "admin" } })).toEqual(allow());
    expect(authorizeAdminUserAction({ action: "update", actor: other, target, patch: { role: "super_admin", full_name: "გიორგი" } })).toEqual(allow());
    expect(authorizeAdminUserAction({ action: "update", actor: other, target, patch: { role: 1 } })).toEqual(deny(403, ADMIN_USER_MSG.protectedAccount));
    expect(authorizeAdminUserAction({ action: "update", actor: other, target, patch: { active: 0 } })).toEqual(deny(403, ADMIN_USER_MSG.protectedAccount));
    expect(authorizeAdminUserAction({ action: "update", actor: other, target, patch: { can_export: false } })).toEqual(deny(403, ADMIN_USER_MSG.editSuperPermissions));
    expect(authorizeAdminUserAction({ action: "update", actor: actorOf("protected"), target, patch: { can_export: false } })).toEqual(deny(400, ADMIN_USER_MSG.protectedNarrow));
    expect(authorizeAdminUserAction({ action: "update", actor: actorOf("protected"), target, patch: { role: "viewer" } })).toEqual(deny(403, ADMIN_USER_MSG.protectedAccount));
  });

  it("პაროლის ძველი აკრძალვა არ იხსნება და დაცულის შეტყობინება უფრო კონკრეტულზე ადრეა", () => {
    const protectedTarget = targetOf("protected");
    const superTarget = targetOf("super2");
    const protectedPassword = authorizeAdminUserAction({ action: "set_password", actor: other, target: protectedTarget });
    expect(protectedPassword).toEqual(deny(403, ADMIN_USER_MSG.protectedPassword));
    expect(authorizeAdminUserAction({ action: "set_password", actor: other, target: superTarget })).toEqual(deny(403, ADMIN_USER_MSG.otherSuperPassword));
    expect(authorizeAdminUserAction({ action: "set_password", actor: actorOf("protected"), target: superTarget })).toEqual(allow());
    expect(authorizeAdminUserAction({ action: "set_password", actor: other, target: targetOf("viewer") })).toEqual(allow());
  });

  it("არააქტიური და უცნობი მოქმედება უარყოფილია", () => {
    expect(authorizeAdminUserAction({ action: "list", actor: actorOf("super", false) })).toEqual(deny(403, ADMIN_USER_MSG.noAccess));
    expect(authorizeAdminUserAction({ action: "delete", actor: actorOf("protected", false), target: targetOf("viewer") })).toEqual(deny(403, ADMIN_USER_MSG.noAccess));
    expect(authorizeAdminUserAction({ action: "delete", actor: null, target: targetOf("viewer") })).toEqual(deny(403, ADMIN_USER_MSG.noAccess));
    expect(authorizeAdminUserAction({ action: "explode", actor: other })).toEqual(deny(400, ADMIN_USER_MSG.unknown));
  });

  it("ჰენდლერი გადაწყვეტილებას ამ ფუნქციით იღებს და სამიზნის ელ-ფოსტას სერვერიდან კითხულობს", () => {
    const handler = readFileSync(new URL("../../supabase/functions/admin-users/handler.ts", import.meta.url), "utf8");
    const index = readFileSync(new URL("../../supabase/functions/admin-users/index.ts", import.meta.url), "utf8");
    const users = readFileSync(new URL("../pages/admin/Users.tsx", import.meta.url), "utf8");
    expect(handler).toContain("authorizeAdminUserAction");
    expect(handler).toContain("findAccountByEmail");
    expect(handler).toContain("account.authUser.email");
    expect(handler).not.toContain("PROTECTED_SUPER_ADMIN_EMAIL");
    expect(index).not.toContain("PROTECTED_SUPER_ADMIN_EMAIL");
    expect(handler).toContain("auth_email");
    expect(handler).not.toContain("ამ ანგარიშის წაშლა შეუძლებელია");
    expect(users).toContain("adminUserRowControls");
    expect(users).toContain("session?.user?.email");
    expect((handler.match(/authorizeAdminUserAction\(/g) ?? []).length).toBeGreaterThanOrEqual(8);
  });
});
