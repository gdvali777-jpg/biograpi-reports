// admin-users-ის ავტორიზაცია. წმინდა ფუნქციაა: იგივეს იყენებს ჰენდლერი და ადმინის გვერდი.
// ელ-ფოსტა აქ უკვე სერვერიდანაა (Auth და/ან profiles). კლიენტის ველი აქ არ შემოდის.
import {
  isProtectedSuperAdmin,
  normalizeRole,
  protectedSuperAdminUpdateNarrows,
  roleForNewUser,
  type PrivilegePatch,
} from "../_shared/domain.ts";

export const ADMIN_USER_MSG = {
  noAccess: "წვდომა აკრძალულია (საჭიროა სუპერ ადმინის უფლება)",
  forbidden: "ამ მომხმარებელზე ეს მოქმედება აკრძალულია",
  protectedAccount: "მთავარი სუპერ ადმინის წაშლა ან როლის შეცვლა შეუძლებელია",
  superLink: "სხვა სუპერ ადმინისთვის ბმულის გენერირება აკრძალულია",
  otherSuper: "სხვა სუპერ ადმინის წაშლა, გათიშვა ან როლის შეცვლა შეუძლებელია",
  grantSuper: "სუპერ ადმინის შექმნა ან დანიშვნა მხოლოდ მთავარ სუპერ ადმინს შეუძლია",
  reactivateSuper: "სუპერ ადმინის ჩართვა მხოლოდ მთავარ სუპერ ადმინს შეუძლია",
  editSuperPermissions: "სუპერ ადმინის უფლებების შეცვლა მხოლოდ მთავარ სუპერ ადმინს შეუძლია",
  emailTaken: "ეს ელ-ფოსტა უკვე რეგისტრირებულია",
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

/** სამიზნე დაცულია, თუ Auth-ის ან პროფილის ელ-ფოსტა ემთხვევა. */
export function isProtectedAccount(
  input: { email?: string | null; profileEmail?: string | null } | null | undefined,
): boolean {
  if (!input) return false;
  return isProtectedSuperAdmin(input.email) || isProtectedSuperAdmin(input.profileEmail);
}

/** გამომძახებელი დაცულია მხოლოდ Auth-ის ელ-ფოსტით. profiles.email ამას არ ანიჭებს. */
export function isProtectedCaller(actor: { email?: string | null } | null | undefined): boolean {
  return isProtectedSuperAdmin(actor?.email);
}

function deny(status: 400 | 403, error: string): AdminUsersDecision {
  return { allow: false, status, error };
}

function allow(): AdminUsersDecision {
  return { allow: true };
}

/** იგივე კარი, რაც admin-users დღეს იყენებს: სუპერ ადმინი, ძველი admin, ან Auth-ის დაცული ელ-ფოსტა. არააქტიური ვერ შედის. */
function actorCanManage(actor: AdminUsersActor): boolean {
  if (actor.active === false) return false;
  if (isProtectedCaller(actor)) return true;
  const role = actor.role ?? "";
  return role === "super_admin" || role === "admin";
}

function isSuperAccount(input: { email?: string | null; profileEmail?: string | null; role?: string | null }): boolean {
  if (isProtectedAccount(input)) return true;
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

function reactivates(patch: AdminUsersPatch | null | undefined): boolean {
  return !!patch && patch.active !== undefined && !!patch.active;
}

function editsPermissions(patch: AdminUsersPatch | null | undefined): boolean {
  if (!patch) return false;
  return patch.modules !== undefined
    || patch.reports !== undefined
    || patch.project_scope !== undefined
    || patch.can_export !== undefined
    || patch.can_view_pii !== undefined
    || patch.can_export_until !== undefined
    || patch.can_view_pii_until !== undefined;
}

function promotesToSuper(targetSuper: boolean, patch: AdminUsersPatch | null | undefined): boolean {
  if (targetSuper) return false;
  const next = nextRole(patch);
  return next === "super_admin";
}

/** ახალი ანგარიში. სუპერ ადმინს (დაცული ელ-ფოსტის ჩათვლით) მხოლოდ მთავარი სუპერ ადმინი ქმნის. */
function creatingRole(input: {
  actor: AdminUsersActor;
  target: AdminUsersTarget | null;
  requestedRole?: unknown;
}): AdminUsersDecision | null {
  const decided = roleForNewUser({
    email: input.target?.email || input.target?.profileEmail || "",
    requestedRole: input.requestedRole ?? input.target?.role,
    callerEmail: input.actor.email,
    callerRole: input.actor.role,
  });
  if ("error" in decided) return deny(403, decided.error);
  if (decided.role === "super_admin" && !isProtectedCaller(input.actor)) return deny(403, ADMIN_USER_MSG.grantSuper);
  return null;
}

/** ერთი მოქმედების გადაწყვეტილება. დაცული მისამართი ყოველთვის g.dvali@biograpi.ge-ა. */
export function authorizeAdminUserAction(input: {
  action: string;
  actor: AdminUsersActor | null | undefined;
  target?: AdminUsersTarget | null;
  patch?: AdminUsersPatch | null;
  requestedRole?: unknown;
}): AdminUsersDecision {
  const actor = input.actor;
  if (!actor || !actorCanManage(actor)) return deny(403, ADMIN_USER_MSG.noAccess);
  if (!KNOWN_ACTIONS.has(input.action)) return deny(400, ADMIN_USER_MSG.unknown);

  const target = input.target ?? null;
  const same = !!target && sameAccount(actor, target);
  const targetProtected = !!target && isProtectedAccount(target);
  const targetSuper = !!target && isSuperAccount(target);
  const callerProtected = isProtectedCaller(actor);

  if (input.action === "list") return allow();

  if (input.action === "set_password") {
    if (targetProtected && !same) return deny(403, ADMIN_USER_MSG.protectedPassword);
    if (targetSuper && !same && !callerProtected) return deny(403, ADMIN_USER_MSG.otherSuperPassword);
    return allow();
  }

  if (input.action === "delete") {
    if (targetProtected) return deny(403, ADMIN_USER_MSG.protectedAccount);
    if (targetSuper && !(callerProtected && !same)) return deny(403, ADMIN_USER_MSG.otherSuper);
    if (same) return deny(400, ADMIN_USER_MSG.selfDelete);
    return allow();
  }

  if (input.action === "update") {
    const patch = input.patch ?? {};
    const demote = demotesSuper(targetSuper, patch);
    const deactivate = deactivates(patch);
    const promote = promotesToSuper(targetSuper, patch);
    const reactivate = reactivates(patch);
    if (targetProtected && (demote || deactivate)) return deny(403, ADMIN_USER_MSG.protectedAccount);
    if (reactivate && targetSuper && !callerProtected) return deny(403, ADMIN_USER_MSG.reactivateSuper);
    if (editsPermissions(patch) && targetSuper && !callerProtected) return deny(403, ADMIN_USER_MSG.editSuperPermissions);
    if (targetProtected && protectedSuperAdminUpdateNarrows(patch)) return deny(400, ADMIN_USER_MSG.protectedNarrow);
    if ((demote || deactivate) && targetSuper && !(callerProtected && !same)) return deny(403, ADMIN_USER_MSG.otherSuper);
    if (same && (demote || deactivate)) return deny(400, ADMIN_USER_MSG.selfDemote);
    if (promote && !callerProtected) return deny(403, ADMIN_USER_MSG.grantSuper);
    return allow();
  }

  if (input.action === "create_with_password" && target?.exists) return deny(400, ADMIN_USER_MSG.emailTaken);

  // არსებულ სუპერ ადმინზე ბმული (invite_link, resend, და invite თუ ანგარიში უკვე არის) მხოლოდ საკუთარ თავზე.
  if (target?.exists && (input.action === "invite" || input.action === "invite_link" || input.action === "resend")) {
    if (targetSuper && !same) return deny(403, ADMIN_USER_MSG.superLink);
    return allow();
  }

  if (input.action === "invite" || input.action === "invite_link" || input.action === "create_with_password") {
    const blocked = creatingRole({ actor, target, requestedRole: input.requestedRole });
    if (blocked) return blocked;
    return allow();
  }

  return deny(400, ADMIN_USER_MSG.unknown);
}

/** ადმინის ცხრილის ღილაკები. სერვერის იგივე გადაწყვეტილებაა, მხოლოდ სარკე. */
export function adminUserRowControls(
  actor: AdminUsersActor,
  user: { id: string; email?: string | null; role?: string | null },
) {
  const target: AdminUsersTarget = {
    id: user.id,
    email: user.email,
    profileEmail: user.email,
    role: user.role,
    exists: true,
  };
  const base = { actor, target };
  return {
    link: authorizeAdminUserAction({ ...base, action: "invite_link" }),
    resend: authorizeAdminUserAction({ ...base, action: "resend" }),
    delete: authorizeAdminUserAction({ ...base, action: "delete" }),
    demote: authorizeAdminUserAction({ ...base, action: "update", patch: { role: "viewer" } }),
    deactivate: authorizeAdminUserAction({ ...base, action: "update", patch: { active: false } }),
    reactivate: authorizeAdminUserAction({ ...base, action: "update", patch: { active: true } }),
    password: authorizeAdminUserAction({ ...base, action: "set_password" }),
  };
}
