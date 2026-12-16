// Cold Leads (გაყიდვები): 2023 წლიდან pipeline-0-ის ყველა გარიგება, 10 სვეტით.
// მონაცემს აბრუნებს cold_leads_report() — სერვერზე გვერდებად, პროექტის სკოპით და PII-ის ფილტრით.

export type ColdLeadRow = {
  deal_id: number;
  title: string | null;
  date_create: string | null;
  contact_id: number | null;
  contact_name: string | null;
  project: string | null;
  junk_comment: string | null;
  manager_comment: string | null;
  comment: string | null;
  work_phone: string | null;
  work_email: string | null;
  stage_id: string | null;
  stage: string | null;
  junk_stage: string | null;
};

export type ColdLeadsMeta = {
  can_view_pii: boolean;
  since: string;
  total: number;
  total_base: number;
  limit: number;
  offset: number;
  contacts_synced: number;
  projects: string[];
  stages: { id: string; name: string; count: number }[];
};

export type ColdLeadsReport = { meta: ColdLeadsMeta; rows: ColdLeadRow[] };

export type ColdLeadsQuery = { limit: number; offset: number; project: string; stage: string; q: string };

export const COLD_LEADS_PAGE = 100;

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || d);

export function parseColdLeadsReport(data: unknown): ColdLeadsReport {
  const d = (data ?? {}) as any;
  const m = d.meta ?? {};
  const rows = Array.isArray(d.rows) ? d.rows : [];
  return {
    meta: {
      can_view_pii: m.can_view_pii === true,
      since: String(m.since ?? "2023-01-01"),
      total: num(m.total),
      total_base: num(m.total_base),
      limit: num(m.limit, COLD_LEADS_PAGE),
      offset: num(m.offset),
      contacts_synced: num(m.contacts_synced),
      projects: Array.isArray(m.projects) ? m.projects.map(String) : [],
      stages: Array.isArray(m.stages) ? m.stages.map((s: any) => ({ id: String(s.id), name: String(s.name ?? s.id), count: num(s.count) })) : [],
    },
    rows: rows.map((r: any) => ({
      deal_id: num(r.deal_id),
      title: str(r.title),
      date_create: str(r.date_create),
      contact_id: r.contact_id ? num(r.contact_id) : null,
      contact_name: str(r.contact_name),
      project: str(r.project),
      junk_comment: str(r.junk_comment),
      manager_comment: str(r.manager_comment),
      comment: str(r.comment),
      work_phone: str(r.work_phone),
      work_email: str(r.work_email),
      stage_id: str(r.stage_id),
      stage: str(r.stage) ?? str(r.stage_id),
      junk_stage: str(r.junk_stage),
    })),
  };
}

/** კონტაქტის სახელი: PII-ის გარეშე „კონტაქტი #ID“, კონტაქტის გარეშე „—“. */
export function coldContactLabel(r: ColdLeadRow, pii: boolean): string {
  if (!r.contact_id) return "—";
  return pii && r.contact_name ? r.contact_name : `კონტაქტი #${r.contact_id}`;
}

export const COLD_LEADS_HEADERS = [
  "გარიგება", "გარიგების ID", "კონტაქტი", "პროექტი", "Junk status comment", "Comment for sales managers",
  "კომენტარი", "Contact: სამსახურის ტელეფონი", "Contact: Work E-mail", "ეტაპი", "დაჯანქვის ეტაპი", "შექმნის თარიღი",
];

export function coldLeadsCsv(rows: ColdLeadRow[], pii: boolean): (string | number | null)[][] {
  return [
    COLD_LEADS_HEADERS,
    ...rows.map((r) => [
      r.title ?? `#${r.deal_id}`,
      r.deal_id,
      coldContactLabel(r, pii),
      r.project,
      r.junk_comment,
      r.manager_comment,
      r.comment,
      pii ? r.work_phone : null,
      pii ? r.work_email : null,
      r.stage,
      r.junk_stage,
      r.date_create ? r.date_create.slice(0, 10) : null,
    ]),
  ];
}

export function demoColdLeads(pii: boolean, q: ColdLeadsQuery): ColdLeadsReport {
  const all: ColdLeadRow[] = Array.from({ length: 12 }, (_, i) => ({
    deal_id: 90000 + i,
    title: `დემო გარიგება ${i + 1}`,
    date_create: `2025-0${(i % 9) + 1}-1${i % 9}T10:00:00+04:00`,
    contact_id: 5000 + i,
    contact_name: pii ? `დემო კონტაქტი ${i + 1}` : null,
    project: ["HISNI", "SAKENI", "MATIANI"][i % 3],
    junk_comment: i % 2 ? "აღარ არის დაინტერესებული" : null,
    manager_comment: i % 3 ? null : "დაურეკოს თვის ბოლოს",
    comment: null,
    work_phone: pii ? `+995 555 00 00 ${String(i).padStart(2, "0")}` : null,
    work_email: pii ? `demo${i + 1}@example.com` : null,
    stage_id: i % 2 ? "LOSE" : "NEW",
    stage: i % 2 ? "დაჯანქვა" : "ახალი",
    junk_stage: i % 2 ? "კონსულტაცია" : null,
  }));
  const rows = all.filter((r) => (!q.project || r.project === q.project) && (!q.stage || r.stage_id === q.stage));
  return {
    meta: {
      can_view_pii: pii, since: "2023-01-01", total: rows.length, total_base: all.length, limit: q.limit, offset: q.offset,
      contacts_synced: all.length, projects: ["HISNI", "MATIANI", "SAKENI"],
      stages: [{ id: "NEW", name: "ახალი", count: 6 }, { id: "LOSE", name: "დაჯანქვა", count: 6 }],
    },
    rows: rows.slice(q.offset, q.offset + q.limit),
  };
}
