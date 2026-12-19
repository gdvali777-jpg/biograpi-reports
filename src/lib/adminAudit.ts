/** ადმინის ჟურნალის და სინქის მდგომარეობის ტიპები და ტექსტები. */
import { MODULE_LABEL, REPORT_LABEL, ROLE_LABEL } from "./domain";
import { untilLabel } from "./adminGrants";

export type AuditRow = { id: number; at: string; actor_email: string | null; action: string; target_email: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null };
export type SyncHealth = {
  last_success: string | null;
  last_run: { id: number; trigger: string; status: string; phase: string | null; started_at: string; finished_at: string | null; message: string | null } | null;
  errors_24h: number; errors_7d: number; runs_24h: number;
  cycle_phase: string; quality_done_at: string | null;
  alert: { state?: string; problem?: string | null; sent_at?: string; last_kind?: string } | null;
};

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  invite: "მოწვევა (ელ-ფოსტით)",
  invite_link: "მოწვევის ბმული",
  recovery_link: "პაროლის აღდგენის ბმული",
  invite_resent: "მოწვევა ხელახლა",
  recovery_resent: "აღდგენა ხელახლა",
  create_with_password: "შექმნა პაროლით",
  update: "წვდომის ცვლილება",
  deactivate: "გათიშვა",
  reactivate: "ჩართვა",
  set_password: "პაროლის დაყენება",
  delete: "წაშლა",
  profile_change_direct: "ცვლილება ბაზაში პირდაპირ",
  profile_insert_direct: "დამატება ბაზაში პირდაპირ",
  profile_delete_direct: "წაშლა ბაზაში პირდაპირ",
  grant_expired: "დროებითი უფლების ვადა გავიდა",
  invite_expired: "მოწვევის ვადა გავიდა (7 დღე)",
};

const FIELD_LABEL: Record<string, string> = {
  full_name: "სახელი", role: "როლი", modules: "მიმართულებები", reports: "რეპორტები", project_scope: "პროექტები",
  can_export: "ექსპორტი", can_view_pii: "პერსონალური", active: "აქტიური",
  can_export_until: "ექსპორტის ვადა", can_view_pii_until: "პერსონალურის ვადა",
};

function show(key: string, v: unknown): string {
  if ((v === null || v === undefined) && key.endsWith("_until")) return "უვადოდ";
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "კი" : "არა";
  if (key === "role") return ROLE_LABEL[String(v)] ?? String(v);
  if (key === "can_export_until" || key === "can_view_pii_until") return untilLabel(String(v)) || String(v);
  if (Array.isArray(v)) {
    if (!v.length) return key === "project_scope" ? "ყველა" : "არცერთი";
    if (key === "modules") return v.map((m) => MODULE_LABEL[m as keyof typeof MODULE_LABEL] ?? m).join(", ");
    if (key === "reports") return `${v.length} რეპორტი`;
    return v.join(", ");
  }
  return String(v);
}

/** „როლი: დამკვირვებელი → აღმასრულებელი; ექსპორტი: არა → კი“ */
export function auditChange(r: Pick<AuditRow, "before" | "after">): string {
  const keys = [...new Set([...Object.keys(r.before ?? {}), ...Object.keys(r.after ?? {})])];
  return keys.map((k) => {
    const b = r.before?.[k];
    const a = r.after?.[k];
    if (k === "reports" && Array.isArray(b) && Array.isArray(a)) {
      const added = a.filter((x) => !b.includes(x)).map((x) => REPORT_LABEL[x as keyof typeof REPORT_LABEL] ?? x);
      const removed = b.filter((x) => !a.includes(x)).map((x) => REPORT_LABEL[x as keyof typeof REPORT_LABEL] ?? x);
      return `რეპორტები: ${[added.length ? `+ ${added.join(", ")}` : "", removed.length ? `− ${removed.join(", ")}` : ""].filter(Boolean).join("; ") || "იგივე"}`;
    }
    if (r.before == null) return `${FIELD_LABEL[k] ?? k}: ${show(k, a)}`;
    if (r.after == null) return `${FIELD_LABEL[k] ?? k}: ${show(k, b)}`;
    return `${FIELD_LABEL[k] ?? k}: ${show(k, b)} → ${show(k, a)}`;
  }).join("; ");
}

export function auditCsvRows(rows: AuditRow[]): string[][] {
  return [
    ["დრო (UTC)", "ვინ", "ქმედება", "ვის", "ცვლილება", "ადრე (JSON)", "შემდეგ (JSON)"],
    ...rows.map((r) => [
      r.at, r.actor_email ?? "", AUDIT_ACTION_LABEL[r.action] ?? r.action, r.target_email ?? "", auditChange(r),
      r.before ? JSON.stringify(r.before) : "", r.after ? JSON.stringify(r.after) : "",
    ]),
  ];
}
