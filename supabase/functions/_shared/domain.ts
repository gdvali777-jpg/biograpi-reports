// წმინდა წესები Bitrix-ის ეტაპების, გარიგების ტიპისა და წვდომისთვის.
// იგივე ფაილს იყენებს bitrix-sync, admin-users და ფრონტის ტესტები — ლოგიკა ერთ ადგილზეა.

export const DEFAULT_SYNC_PIPELINES = [0, 3, 4] as const;

export const SUPER_ADMIN_EMAIL = "g.dvali@biograpi.ge";

export type StageGroup = "lead" | "active" | "booked" | "contracted" | "lost" | "waitlist" | "cancel" | "change" | "aftersale" | "other";
export type DealKind = "sale" | "cancel" | "change" | "other";
export type AppRole = "super_admin" | "executive" | "department_head" | "viewer";

export const MODULE_KEYS = ["sales", "marketing", "finance", "operations", "admin"] as const;
export const REPORT_KEYS = [
  "overview",
  "sales_report",
  "cancellations_report",
  "apartment_changes_report",
  "funnel",
  "lead_cycle",
  "deals",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];
export type ReportKey = (typeof REPORT_KEYS)[number];

/** ოთხი აქტიური ხელშეკრულების ეტაპი — გაყიდვების Excel-ის ჭრილი. */
export const ACTIVE_CONTRACT_STAGES = [
  "დასრულება",
  "გადამოწმებული/პირველი ტრანში",
  "გადასამოწმებელი ხელშეკრულება",
  "დახარვეზებული ხელშეკრულება",
] as const;

export const ROLE_LABEL: Record<string, string> = {
  super_admin: "სუპერ ადმინი",
  executive: "აღმასრულებელი",
  department_head: "დეპარტამენტის ხელმძღვანელი",
  viewer: "დამკვირვებელი",
  admin: "სუპერ ადმინი",
  user: "დამკვირვებელი",
};

export const REPORT_LABEL: Record<ReportKey, string> = {
  overview: "მიმოხილვა",
  sales_report: "გაყიდვების რეპორტი",
  cancellations_report: "გაუქმების რეპორტი",
  apartment_changes_report: "ბინის ცვლილების რეპორტი",
  funnel: "ფანელი",
  lead_cycle: "ლიდის / ციკლის დრო",
  deals: "გარიგებები",
};

export const MODULE_LABEL: Record<ModuleKey, string> = {
  sales: "გაყიდვები",
  marketing: "მარკეტინგი",
  finance: "ფინანსები",
  operations: "ოპერაციები",
  admin: "ადმინისტრირება",
};

const CONTRACT_NAME = /დასრულება|გადასამოწმებელი ხელშეკრულება|დახარვეზებული|პირველი ტრანში/;

/** გაყიდვების მილსადენი. KPI მხოლოდ აქედან ითვლება — After Sale (3) იგივე მოვლენებს იმეორებს. */
export const SALES_PIPELINE = 0;
/** ხელშეკრულების გაუქმება Pipeline 0-ში. */
export const CANCEL_STAGE_ID = "30";
/** ბინის ცვლილება Pipeline 0-ში. */
export const CHANGE_STAGE_ID = "31";

/** დადასტურებული Bitrix24 ველები (crm.biograpi.ge). auto-map ამ კოდებს არ გადაფარავს. */
export const BITRIX_FIELDS = {
  project: "UF_CRM_1695822282629",
  floor: "UF_CRM_1657706704459",
  apartment_no: "UF_CRM_1657706778710",
  area: "UF_CRM_1657706595971",
  contract_date: "UF_CRM_1667309488937",
  contract_cancel_date: "UF_CRM_1719995175781",
  change_date: "UF_CRM_1727089544092",
  changed_deal_id: "UF_CRM_1722262745",
  product_type: "UF_CRM_1684836296095",
  cancel_type: "UF_CRM_1676377856021",
  cancel_penalty: "UF_CRM_1739965423056",
  cancel_commission: "UF_CRM_1676361478076",
  channel: "UF_CRM_1684838976302",
} as const;

/** UF_CRM_1684836296095: 420 ბინა, 421 კომერციული, 422 პარკინგი, 423 საოფისე, 612 პენტჰაუსი. */
export const PRODUCT_TYPE_LABEL: Record<string, string> = {
  "420": "ბინა",
  "421": "კომერციული",
  "422": "პარკინგი",
  "423": "საოფისე",
  "612": "პენტჰაუსი",
};

export function productTypeLabel(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "—";
  return PRODUCT_TYPE_LABEL[raw] ?? raw;
}

/** "19,765.90" → 19765.9. მძიმე ათასის გამყოფიც არის და ათწილადიც. */
export function parseBitrixNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let s = String(Array.isArray(value) ? value[0] : value).split("|")[0].replace(/\s/g, "");
  if (!s) return null;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (s.includes(",") && !s.includes(".")) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Excel-ის ფასი = OPPORTUNITY (amount), USD. */
export function excelPrice(deal: { amount?: number | null; price?: number | null; total_price?: number | null; apt?: { total: number | null } | null }): number | null {
  const ordered = [deal.amount, deal.price, deal.apt?.total, deal.total_price];
  for (const value of ordered) {
    if (value !== null && value !== undefined && Number.isFinite(value) && value !== 0) return value;
  }
  for (const value of ordered) {
    if (value !== null && value !== undefined && Number.isFinite(value)) return value;
  }
  return null;
}

/** „93774,“ → „93774“. ცარიელი მნიშვნელობა ცვლილების ბმული არ არის. */
export function normalizeChangedDealId(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const match = String(value).match(/\d+/);
  if (!match) return null;
  return match[0];
}

/**
 * ეტაპის ჯგუფი.
 * KPI-ის წყარო მხოლოდ Pipeline 0-ის ზუსტი ეტაპებია: 30 = გაუქმება, 31 = ბინის ცვლილება.
 * C3:* (After Sale) ინფორმაციულია — C3:WON გაყიდვაში არ შედის. მილსადენი 4 ძველი 2023 წლის ნარჩენია.
 */
export function classifyStageGroup(
  stageId: string | null | undefined,
  stageName: string | null | undefined,
  semantics: string | null | undefined,
  categoryId?: number | null,
): StageGroup {
  const id = (stageId ?? "").trim();
  const name = (stageName ?? "").trim();
  const cat = categoryId ?? null;
  if (id === CHANGE_STAGE_ID) return "change";
  if (id === CANCEL_STAGE_ID) return "cancel";
  if (id.startsWith("C3:")) return "aftersale";
  if (cat === 3 || cat === 4) return "other";
  if (/მომლოდინე/.test(name)) return "waitlist";
  if (semantics === "F" || /(^|:)LOSE$/.test(id) || /^trash$/i.test(name)) return "lost";
  if (semantics === "S" || CONTRACT_NAME.test(name)) return "contracted";
  if (/ბინის დაჯავშნა|ხელშეკრულების გაფორმება|ბე-?ს შეთანხმება/.test(name)) return "booked";
  if (/აქტიური მოლაპარაკება|ჯავშნის რიგი/.test(name)) return "active";
  return "lead";
}

export function classifyDealType(input: {
  stageId?: string | null;
  stageName?: string | null;
  grp?: string | null;
  categoryId?: number | null;
  changedDealId?: string | null;
  changeType?: string | null;
}): DealKind {
  const id = (input.stageId ?? "").trim();
  const name = (input.stageName ?? "").trim();
  const grp = input.grp ?? "";
  const cat = input.categoryId ?? null;
  // ორმხრივი ბმული (62055 ↔ 93774) თავისით ცვლილება არ არის — მხოლოდ ეტაპი 31.
  if (id.startsWith("C3:") || cat === 3 || cat === 4 || grp === "aftersale") return "other";
  if (id === CHANGE_STAGE_ID || grp === "change") return "change";
  if (id === CANCEL_STAGE_ID || grp === "cancel") return "cancel";
  if (grp === "contracted" || ((cat === 0 || cat === null) && !!name && CONTRACT_NAME.test(name))) return "sale";
  return "other";
}

/**
 * სინქრონიზაციის ფილტრი.
 * სრული გავლაც და ინკრემენტიც DATE_MODIFY-ითაა: 2025-ში შექმნილი და 2026-ში დაკონტრაქტებული გარიგება არ იკარგება.
 * ეტაპი 30/31 თარიღით საერთოდ არ იჭრება.
 */
export function bitrixDealListFilter(input: {
  cursorId: number;
  categories: number[];
  sinceIso: string;
  modifyFrom?: string | null;
  stageIds?: string[];
}): Record<string, unknown> {
  const filter: Record<string, unknown> = { ">ID": input.cursorId, CATEGORY_ID: input.categories };
  if (input.stageIds?.length) {
    filter.STAGE_ID = input.stageIds;
    return filter;
  }
  filter[">=DATE_MODIFY"] = input.modifyFrom || input.sinceIso;
  return filter;
}

function categoriesKey(categories: number[] | null | undefined): string {
  return [...(categories ?? [])].map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b).join(",");
}

/** since ან მილსადენების სია რომ შეიცვალოს (მაგ. [0] → [0,3,4]), ისტორია და last_modify თავიდან იწერება. */
export function syncPersistNeedsReset(
  persist: { since?: string | null; categories?: number[] | null },
  since: string,
  categories: number[],
): boolean {
  return persist.since !== since || categoriesKey(persist.categories) !== categoriesKey(categories);
}

export function isActiveContractStage(name: string | null | undefined): boolean {
  const n = (name ?? "").trim();
  return (ACTIVE_CONTRACT_STAGES as readonly string[]).includes(n);
}

export function isCompletionStage(name: string | null | undefined): boolean {
  return (name ?? "").trim() === "დასრულება";
}

export type DealTypeInput = {
  deal_type?: string | null;
  stage_id?: string | null;
  stageName?: string | null;
  grp?: string | null;
  category_id?: number | null;
  changed_deal_id?: string | null;
  change_type?: string | null;
};

function salesPipeline(deal: DealTypeInput): boolean {
  return (deal.category_id ?? SALES_PIPELINE) === SALES_PIPELINE;
}

/** შენახული ტიპი მხოლოდ Pipeline 0-ზე. ეტაპი 30/31 და C3:* უფრო ძლიერია, ვიდრე ბმული ან ძველი deal_type. */
export function resolveDealType(deal: DealTypeInput): DealKind {
  const id = (deal.stage_id ?? "").trim();
  const cat = deal.category_id ?? null;
  if (id.startsWith("C3:") || cat === 3 || cat === 4 || deal.grp === "aftersale") return "other";
  if (id === CHANGE_STAGE_ID || deal.grp === "change") return "change";
  if (id === CANCEL_STAGE_ID || deal.grp === "cancel") return "cancel";
  if (deal.deal_type === "sale" || deal.deal_type === "cancel" || deal.deal_type === "change") {
    if (cat === null || cat === SALES_PIPELINE) return deal.deal_type;
  }
  return classifyDealType({
    stageId: deal.stage_id,
    stageName: deal.stageName,
    grp: deal.grp,
    categoryId: deal.category_id,
  });
}

export function isSaleDeal(deal: DealTypeInput): boolean {
  if (!salesPipeline(deal)) return false;
  const id = (deal.stage_id ?? "").trim();
  if (id === CANCEL_STAGE_ID || id === CHANGE_STAGE_ID || id.startsWith("C3:")) return false;
  if (deal.grp === "cancel" || deal.grp === "change" || deal.grp === "aftersale") return false;
  if (resolveDealType(deal) !== "sale") return false;
  if (deal.stageName && isActiveContractStage(deal.stageName)) return true;
  return deal.grp === "contracted" || resolveDealType(deal) === "sale";
}

export function isCancelDeal(deal: DealTypeInput): boolean {
  if (!salesPipeline(deal)) return false;
  const id = (deal.stage_id ?? "").trim();
  if (id === CHANGE_STAGE_ID || id.startsWith("C3:")) return false;
  return id === CANCEL_STAGE_ID || deal.grp === "cancel" || resolveDealType(deal) === "cancel";
}

export function isChangeDeal(deal: DealTypeInput): boolean {
  if (!salesPipeline(deal)) return false;
  const id = (deal.stage_id ?? "").trim();
  if (id === CANCEL_STAGE_ID || id.startsWith("C3:")) return false;
  return id === CHANGE_STAGE_ID || deal.grp === "change" || resolveDealType(deal) === "change";
}

export function filterSalesStage<T extends { stageName: string }>(rows: T[], mode: "all" | "completion"): T[] {
  return rows.filter((row) => (mode === "completion" ? isCompletionStage(row.stageName) : isActiveContractStage(row.stageName)));
}

export function isProtectedSuperAdmin(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

/** ძველი admin/user მნიშვნელობები ახალ 4 როლზე გადადის. */
export function normalizeRole(role: string | null | undefined): AppRole {
  switch ((role ?? "").trim().toLowerCase()) {
    case "super_admin":
    case "admin":
      return "super_admin";
    case "executive":
      return "executive";
    case "department_head":
      return "department_head";
    default:
      return "viewer";
  }
}

export function cleanModules(value: unknown): ModuleKey[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(MODULE_KEYS);
  return [...new Set(value.map((item) => String(item)).filter((item): item is ModuleKey => allowed.has(item)))];
}

export function cleanReports(value: unknown): ReportKey[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(REPORT_KEYS);
  return [...new Set(value.map((item) => String(item)).filter((item): item is ReportKey => allowed.has(item)))];
}

export function cleanProjects(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => String(item).trim().toUpperCase()).filter((item) => /^[A-Z0-9][A-Z0-9 _-]{0,40}$/.test(item)))];
}

export type AccessProfile = {
  email?: string | null;
  role?: string | null;
  active?: boolean | null;
  modules?: string[] | null;
  reports?: string[] | null;
  project_scope?: string[] | null;
  can_export?: boolean | null;
  can_view_pii?: boolean | null;
};

export type EffectiveAccess = {
  role: AppRole;
  modules: string[];
  reports: string[];
  projectScope: string[];
  allProjects: boolean;
  canExport: boolean;
  canViewPii: boolean;
  manageUsers: boolean;
};

const FULL_ACCESS: EffectiveAccess = {
  role: "super_admin",
  modules: [...MODULE_KEYS],
  reports: [...REPORT_KEYS],
  projectScope: [],
  allProjects: true,
  canExport: true,
  canViewPii: true,
  manageUsers: true,
};

/**
 * სუპერ ადმინი (და G.dvali@biograpi.ge, რეგისტრის მიუხედავად) ყველა შეზღუდვას გვერდს უვლის.
 * დანარჩენებზე მოქმედებს შენახული ტოგლები. ცარიელი project_scope = ყველა პროექტი.
 * reports === undefined ნიშნავს ძველ ჩანაწერს (ყველა რეპორტი); ცარიელი მასივი — არცერთი.
 */
export function effectiveAccess(profile: AccessProfile | null | undefined): EffectiveAccess | null {
  if (!profile) return null;
  if (isProtectedSuperAdmin(profile.email)) return FULL_ACCESS;
  if (profile.active === false) return null;
  if (profile.role === "super_admin" || profile.role === "admin") return FULL_ACCESS;
  const role = normalizeRole(profile.role);
  const scope = profile.project_scope ?? [];
  return {
    role,
    modules: profile.modules ?? [],
    reports: profile.reports ?? [...REPORT_KEYS],
    projectScope: scope,
    allProjects: scope.length === 0,
    canExport: profile.can_export ?? role !== "viewer",
    canViewPii: profile.can_view_pii ?? role !== "viewer",
    manageUsers: false,
  };
}

export function canSeeModule(profile: AccessProfile | null | undefined, module: string): boolean {
  const access = effectiveAccess(profile);
  return !!access && access.modules.includes(module);
}

export function canSeeReport(profile: AccessProfile | null | undefined, report: string): boolean {
  const access = effectiveAccess(profile);
  return !!access && access.reports.includes(report);
}

export function canManageUsers(profile: AccessProfile | null | undefined): boolean {
  return effectiveAccess(profile)?.manageUsers === true;
}

export function canExport(profile: AccessProfile | null | undefined): boolean {
  return effectiveAccess(profile)?.canExport === true;
}

export function canViewPii(profile: AccessProfile | null | undefined): boolean {
  return effectiveAccess(profile)?.canViewPii === true;
}

/** ცარიელი სკოპი ან სუპერ ადმინი — ყველა პროექტი. შედარება ნორმალიზებულ სახელზეა. */
export function projectAllowed(profile: AccessProfile | null | undefined, project: string | null | undefined): boolean {
  const access = effectiveAccess(profile);
  if (!access) return false;
  if (access.allProjects) return true;
  const name = (project ?? "").trim().toUpperCase();
  return access.projectScope.some((item) => item.toUpperCase() === name);
}

export function maskPersonName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "—";
  return trimmed.split(/\s+/).map((part) => `${part[0] ?? ""}.`).join(" ");
}

export function maskPersonalId(id: string | null | undefined): string {
  const compact = (id ?? "").replace(/\s/g, "");
  if (!compact) return "—";
  if (compact.length <= 4) return "••••";
  return `${"•".repeat(compact.length - 4)}${compact.slice(-4)}`;
}

export function displayPersonName(profile: AccessProfile | null | undefined, name: string | null | undefined): string {
  if (!name) return "—";
  return canViewPii(profile) ? name : maskPersonName(name);
}

export function displayPersonalId(profile: AccessProfile | null | undefined, id: string | null | undefined): string {
  if (!id) return "—";
  return canViewPii(profile) ? id : maskPersonalId(id);
}

/** IndexedDB გასაღები: უფლების ცვლილება დღიურ სინქს არ ელოდება. */
export function accessCacheStamp(profile: (AccessProfile & { updated_at?: string | null }) | null | undefined): string {
  if (!profile) return "anon";
  const scope = [...(profile.project_scope ?? [])].map((item) => item.toUpperCase()).sort().join(",");
  const reports = [...(profile.reports ?? [])].sort().join(",");
  return [
    profile.updated_at ?? "",
    profile.role ?? "",
    profile.can_view_pii ? "1" : "0",
    profile.can_export ? "1" : "0",
    scope,
    reports,
  ].join("|");
}

export function defaultGrants(role: AppRole): { modules: ModuleKey[]; reports: ReportKey[]; can_export: boolean; can_view_pii: boolean } {
  if (role === "super_admin" || role === "executive") {
    return { modules: [...MODULE_KEYS], reports: [...REPORT_KEYS], can_export: true, can_view_pii: true };
  }
  if (role === "department_head") {
    return {
      modules: ["sales"],
      reports: ["overview", "sales_report", "cancellations_report", "apartment_changes_report", "funnel", "lead_cycle", "deals"],
      can_export: true,
      can_view_pii: true,
    };
  }
  return { modules: ["sales"], reports: ["overview", "sales_report"], can_export: false, can_view_pii: false };
}
