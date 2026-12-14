// admin-users-ის ავტორიზაცია. წმინდა ფუნქციაა: იგივეს იყენებს ჰენდლერი და ადმინის გვერდი.
// ელ-ფოსტა აქ უკვე სერვერიდანაა (Auth და/ან profiles). კლიენტის ველი აქ არ შემოდის.
import {
  isProtectedSuperAdmin,
  normalizeRole,
  protectedSuperAdminUpdateNarrows,
  resolveProtectedSuperAdminEmail,
  roleForNewUser,
  type PrivilegePatch,
} from "../_shared/domain.ts";

export const ADMIN_USER_MSG = {
  noAccess: "წვდომა აკრძალულია (საჭიროა სუპერ ადმინის უფლება)",
  forbidden: "ამ მომხმარებელზე ეს მოქმედება აკრძალულია",
  protectedAccount: "მთავარი სუპერ ადმინის წაშლა ან როლის შეცვლა შეუძლებელია",
  superLink: "სხვა სუპერ ადმინისთვის ბმულის გენერირება აკრძალულია",
  otherSuper: "სხვა სუპერ ადმინის წაშლა ან როლის შეცვლა შეუძლებელია",
  selfDelete: "საკუთარ თავს ვერ წაშლით",
  selfDemote: "საკუთარ თავს სუპერ ადმინის უფლებას ან წვდომას ვერ ჩამოართმევთ",
  protectedNarrow: "ამ ანგარიშს სუპერ ადმინის სრული წვდომა ვერ მოეხსნება",
  protectedPassword: "ამ ანგარიშის პაროლს მხოლოდ თავად შეცვლის",
  otherSuperPassword: "სხვა სუპერ ადმინის პაროლს მხოლოდ დაცული სუპერ ადმინი შეცვლის",
  unknown: "უცნობი მოქმედება",
} as const;

const KNOWN_ACTIONS = new Set([
  "list",
  "invite",
  "invite_link",
  "create_with_password",
  "resend",
  "update",
  "set_password",
  "delete",
]);

export type AdminUsersActor = {
  id: string;
  /** Auth-ის ელ-ფოსტა (შესვლის იდენტობა). */
  email?: string | null;
  /** profiles.email, თუ Auth-ისგან განსხვავდება. */
  profileEmail?: string | null;
  role?: string | null;
  active?: boolean | null;
};

export type AdminUsersTarget = {
  id?: string | null;
  email?: string | null;
  profileEmail?: string | null;
  role?: string | null;
  /** false = ახალი ანგარიში, რომელიც ჯერ არ არსებობს. */
  exists: boolean;
};

export type AdminUsersPatch = PrivilegePatch;

export type AdminUsersDecision =
  | { allow: true }
  | { allow: false; status: 400 | 403; error: string };

export function isProtectedAccount(
  input: { email?: string | null; profileEmail?: string | null } | null | undefined,
  protectedEmail?: string | null,
): boolean {
  if (!input) return false;
  const expected = resolveProtectedSuperAdminEmail(protectedEmail);
  return isProtectedSuperAdmin(input.email, expected) || isProtectedSuperAdmin(input.profileEmail, expected);
}

function deny(status: 400 | 403, error: string): AdminUsersDecision {
  return { allow: false, status, error };
}

function allow(): AdminUsersDecision {
  return { allow: true };
}

function callerIsProtected(actor: AdminUsersActor, protectedEmail: string): boolean {
  return isProtectedAccount(actor, protectedEmail);
}

/** იგივე კარი, რაც admin-users დღეს იყენებს: სუპერ ადმინი, ძველი admin, ან დაცული ელ-ფოსტა. არააქტიური ვერ შედის. */
function actorCanManage(actor: AdminUsersActor, protectedEmail: string): boolean {
  if (actor.active === false) return false;
  if (callerIsProtected(actor, protectedEmail)) return true;
  const role = actor.role ?? "";
  return role === "super_admin" || role === "admin";
}

function isSuperAccount(input: { email?: string | null; profileEmail?: string | null; role?: string | null }, protectedEmail: string): boolean {
  if (isProtectedAccount(input, protectedEmail)) return true;
  return normalizeRole(input.role) === "super_admin";
}

function sameAccount(actor: AdminUsersActor, target: AdminUsersTarget): boolean {
  if (!target.id) return false;
  return String(actor.id) === String(target.id);
}

function nextRole(patch: AdminUsersPatch | null | undefined): "unchanged" | "invalid" | ReturnType<typeof normalizeRole> {
  if (!patch || patch.role === undefined) return "unchanged";
  if (typeof patch.role !== "string") return "invalid";
  return normalizeRole(patch.role);
}

/** როლის ჩამოწევა მხოლოდ მაშინ, როცა სამიზნე სუპერ ადმინია და ახალი როლი სუპერ ადმინი აღარ არის. */
function demotesSuper(targetSuper: boolean, patch: AdminUsersPatch | null | undefined): boolean {
  if (!targetSuper) return false;
  const next = nextRole(patch);
  if (next === "unchanged") return false;
  if (next === "invalid") return true;
  return next !== "super_admin";
}

function deactivates(patch: AdminUsersPatch | null | undefined): boolean {
  return !!patch && patch.active !== undefined && !patch.active;
}

function creatingRole(input: {
  actor: AdminUsersActor;
  target: AdminUsersTarget | null;
  requestedRole?: unknown;
  protectedEmail: string;
}): AdminUsersDecision | null {
  const decided = roleForNewUser({
    email: input.target?.email || input.target?.profileEmail || "",
    requestedRole: input.requestedRole ?? input.target?.role,
    callerEmail: input.actor.email,
    callerProfileEmail: input.actor.profileEmail,
    callerRole: input.actor.role,
    protectedEmail: input.protectedEmail,
  });
  if ("error" in decided) return deny(403, decided.error);
  return null;
}

/**
 * ერთი მოქმედების გადაწყვეტილება.
 * `protectedEmail` არის უკვე ამოხსნილი მისამართი (ნაგულისხმევი ან PROTECTED_SUPER_ADMIN_EMAIL).
 */
export function authorizeAdminUserAction(input: {
  action: string;
  actor: AdminUsersActor | null | undefined;
  target?: AdminUsersTarget | null;
  patch?: AdminUsersPatch | null;
  requestedRole?: unknown;
  protectedEmail?: string | null;
}): AdminUsersDecision {
  const protectedEmail = resolveProtectedSuperAdminEmail(input.protectedEmail);
  const actor = input.actor;
  if (!actor || !actorCanManage(actor, protectedEmail)) return deny(403, ADMIN_USER_MSG.noAccess);
  if (!KNOWN_ACTIONS.has(input.action)) return deny(400, ADMIN_USER_MSG.unknown);

  const target = input.target ?? null;
  const same = !!target && sameAccount(actor, target);
  const targetProtected = !!target && isProtectedAccount(target, protectedEmail);
  const targetSuper = !!target && isSuperAccount(target, protectedEmail);
  const callerProtected = callerIsProtected(actor, protectedEmail);

  if (input.action === "list") return allow();

  if (input.action === "set_password") {
    if (targetProtected && !same) return deny(403, ADMIN_USER_MSG.protectedPassword);
    if (targetSuper && !same && !callerProtected) return deny(403, ADMIN_USER_MSG.otherSuperPassword);
    return allow();
  }

  if (input.action === "delete") {
    if (targetProtected) return deny(403, ADMIN_USER_MSG.protectedAccount);
    if (same) return deny(400, ADMIN_USER_MSG.selfDelete);
    if (targetSuper && !callerProtected) return deny(403, ADMIN_USER_MSG.otherSuper);
    return allow();
  }

  if (input.action === "update") {
    const patch = input.patch ?? {};
    const demote = demotesSuper(targetSuper, patch);
    const deactivate = deactivates(patch);
    if (targetProtected && (demote || deactivate)) return deny(403, ADMIN_USER_MSG.protectedAccount);
    if (targetProtected && protectedSuperAdminUpdateNarrows(patch)) return deny(400, ADMIN_USER_MSG.protectedNarrow);
    if (same && (demote || deactivate)) return deny(400, ADMIN_USER_MSG.selfDemote);
    if (demote && !callerProtected) return deny(403, ADMIN_USER_MSG.otherSuper);
    return allow();
  }

  // არსებულ სუპერ ადმინზე ბმული (invite_link, resend, და invite თუ ანგარიში უკვე არის) მხოლოდ საკუთარ თავზე.
  if (target?.exists && (input.action === "invite" || input.action === "invite_link" || input.action === "resend")) {
    if (targetSuper && !same) return deny(403, ADMIN_USER_MSG.superLink);
    return allow();
  }

  if (input.action === "invite" || input.action === "invite_link" || input.action === "create_with_password") {
    const blocked = creatingRole({ actor, target, requestedRole: input.requestedRole, protectedEmail });
    if (blocked) return blocked;
    return allow();
  }

  return deny(400, ADMIN_USER_MSG.unknown);
}

/** ადმინის ცხრილის ღილაკები. სერვერის იგივე გადაწყვეტილებაა, მხოლოდ სარკე. */
export function adminUserRowControls(
  actor: AdminUsersActor,
  user: { id: string; email?: string | null; role?: string | null },
  protectedEmail?: string | null,
) {
  const target: AdminUsersTarget = {
    id: user.id,
    email: user.email,
    profileEmail: user.email,
    role: user.role,
    exists: true,
  };
  const base = { actor, target, protectedEmail };
  return {
    link: authorizeAdminUserAction({ ...base, action: "invite_link" }),
    resend: authorizeAdminUserAction({ ...base, action: "resend" }),
    delete: authorizeAdminUserAction({ ...base, action: "delete" }),
    demote: authorizeAdminUserAction({ ...base, action: "update", patch: { role: "viewer" } }),
    deactivate: authorizeAdminUserAction({ ...base, action: "update", patch: { active: false } }),
    password: authorizeAdminUserAction({ ...base, action: "set_password" }),
  };
}
