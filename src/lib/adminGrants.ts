/** დროებითი ექსპორტი/პერსონალური, მოწვევის ვადა და როლის შაბლონები (ადმინის ფორმისთვის). */
import { cleanModules, cleanProjects, cleanReports, normalizeRole, type AppRole } from "./domain";

export const INVITE_EXPIRY_DAYS = 7;

/** "2026-12-26" → იმ დღის ბოლო თბილისის დროით (ISO). ცარიელი → უვადოდ (null). */
export function untilFromDay(day: string | null | undefined): string | null {
  const d = (day ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  return new Date(`${d}T23:59:59+04:00`).toISOString();
}

/** ISO ვადა → თბილისის თარიღი "YYYY-MM-DD" (date input-ისთვის). */
export function dayFromUntil(until: string | null | undefined): string {
  if (!until) return "";
  const t = Date.parse(until);
  if (Number.isNaN(t)) return "";
  return new Date(t + 4 * 3_600_000).toISOString().slice(0, 10);
}

/** "26.12.2026-მდე" */
export function untilLabel(until: string | null | undefined): string {
  const d = dayFromUntil(until);
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y}-მდე`;
}

/** დღევანდელი თბილისის თარიღი — date input-ის min. */
export function todayTbilisi(now: number = Date.now()): string {
  return new Date(now + 4 * 3_600_000).toISOString().slice(0, 10);
}

export type RoleTemplate = {
  id: number;
  name: string;
  role: AppRole;
  modules: string[];
  reports: string[];
  project_scope: string[];
  can_export: boolean;
  can_view_pii: boolean;
};

export type RoleTemplateDraft = Omit<RoleTemplate, "id">;

/** შაბლონში სუპერ ადმინი არ ინახება (ის ყოველთვის სრულ წვდომას იღებს). */
export function templateDraft(name: string, v: { role: AppRole; modules: string[]; reports: string[]; project_scope: string[]; can_export: boolean; can_view_pii: boolean }): RoleTemplateDraft | { error: string } {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return { error: "შაბლონის სახელი ცარიელია" };
  if (clean.length > 60) return { error: "შაბლონის სახელი მაქსიმუმ 60 სიმბოლოა" };
  const role = normalizeRole(v.role);
  if (role === "super_admin") return { error: "სუპერ ადმინის შაბლონი არ ინახება" };
  return {
    name: clean,
    role,
    modules: cleanModules(v.modules),
    reports: cleanReports(v.reports),
    project_scope: cleanProjects(v.project_scope),
    can_export: !!v.can_export,
    can_view_pii: !!v.can_view_pii,
  };
}

export function parseTemplates(data: unknown): RoleTemplate[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({
      id: Number(x.id),
      name: String(x.name ?? ""),
      role: normalizeRole(String(x.role ?? "viewer")),
      modules: cleanModules(x.modules),
      reports: cleanReports(x.reports),
      project_scope: cleanProjects(x.project_scope),
      can_export: x.can_export === true,
      can_view_pii: x.can_view_pii === true,
    }))
    .filter((t) => Number.isFinite(t.id) && t.name && t.role !== "super_admin");
}
