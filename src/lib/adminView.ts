/** ადმინის მომხმარებლების ცხრილის ძებნა/ფილტრი და „რეალური წვდომის“ ნახვა (მხოლოდ ჩვენება, უფლებებს არ ცვლის). */
import type { AdminUser } from "./types";
import {
  MODULE_KEYS, MODULE_LABEL, REPORT_KEYS, REPORT_LABEL, REPORT_MODULE, ROLE_LABEL,
  canSeeModule, canSeeReport, effectiveAccess, isProtectedSuperAdmin, normalizeRole, type ReportKey,
} from "./domain";

export type UserState = "disabled" | "invited" | "never" | "active";
export const USER_STATE_LABEL: Record<UserState, string> = {
  disabled: "გათიშული",
  invited: "მოწვეული",
  never: "ჯერ არ შესულა",
  active: "აქტიური",
};

export function userState(u: AdminUser): UserState {
  if (!u.active) return "disabled";
  if (!u.last_sign_in_at) return u.confirmed_at ? "never" : "invited";
  return "active";
}

export type UserFilter = { q: string; role: string; state: "" | UserState };
export const EMPTY_USER_FILTER: UserFilter = { q: "", role: "", state: "" };

export function filterUsers(users: AdminUser[], f: UserFilter): AdminUser[] {
  const q = f.q.trim().toLowerCase();
  return users.filter((u) => {
    if (q && !`${u.full_name ?? ""} ${u.email ?? ""}`.toLowerCase().includes(q)) return false;
    if (f.role) {
      const role = isProtectedSuperAdmin(u.email) ? "super_admin" : normalizeRole(u.role);
      if (role !== f.role) return false;
    }
    if (f.state && userState(u) !== f.state) return false;
    return true;
  });
}

/** რეპორტები, რომლებიც ამ მომხმარებელს რეალურად უჩანს (მიმართულების წესის ჩათვლით). */
export function visibleReports(u: AdminUser): ReportKey[] {
  return (REPORT_KEYS as readonly ReportKey[]).filter((k) => canSeeReport(u, k) && canSeeModule(u, REPORT_MODULE[k]));
}

export type AccessSummary = {
  role: string;
  full: boolean;
  disabled: boolean;
  modules: { key: string; label: string; reports: string[] }[];
  projects: string;
  canExport: boolean;
  canViewPii: boolean;
};

export function accessSummary(u: AdminUser): AccessSummary {
  const access = effectiveAccess(u);
  const locked = isProtectedSuperAdmin(u.email);
  const role = locked ? "super_admin" : normalizeRole(u.role);
  const visible = new Set(visibleReports(u));
  const modules = (MODULE_KEYS as readonly string[])
    .filter((m) => canSeeModule(u, m))
    .map((m) => ({
      key: m,
      label: MODULE_LABEL[m as keyof typeof MODULE_LABEL] ?? m,
      reports: (REPORT_KEYS as readonly ReportKey[]).filter((k) => REPORT_MODULE[k] === m && visible.has(k)).map((k) => REPORT_LABEL[k]),
    }));
  return {
    role: ROLE_LABEL[role] ?? role,
    full: !!access && access.manageUsers,
    disabled: !access,
    modules,
    projects: !access ? "—" : access.allProjects ? "ყველა პროექტი" : access.projectScope.join(", "),
    canExport: !!access?.canExport,
    canViewPii: !!access?.canViewPii,
  };
}
