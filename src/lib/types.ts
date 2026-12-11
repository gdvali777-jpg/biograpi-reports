export type Group = "lead" | "active" | "booked" | "contracted" | "lost" | "waitlist" | "other";

export const GROUP_LABEL: Record<Group, string> = {
  lead: "ლიდი / დამუშავება",
  active: "აქტიური",
  booked: "დაჯავშნილი",
  contracted: "კონტრაქტი",
  lost: "წაგებული",
  waitlist: "მომლოდინეთა სია",
  other: "სხვა",
};
export const GROUP_ORDER: Group[] = ["lead", "active", "booked", "contracted", "lost", "waitlist", "other"];
/** ფანელის რანგი — წინსვლა მხოლოდ ამ 4 ჯგუფით. */
export const GROUP_RANK: Partial<Record<Group, number>> = { lead: 1, active: 2, booked: 3, contracted: 4 };

export type Stage = {
  id: string; category_id: number; name: string; sort: number;
  semantics: string | null; color: string | null; grp: Group; grp_locked: boolean;
};

export type Deal = {
  id: number; title: string | null; category_id: number; stage_id: string; type_id: string | null;
  source_id: string | null; source_name: string | null; channel: string | null; project_raw: string | null;
  block: string | null; floor: string | null; apartment_no: string | null; apt_type: string | null;
  area: number | null; price_sqm: number | null; total_price: number | null; amount: number | null; currency: string | null;
  assigned_by_id: number | null; assigned_name: string | null; contact_id: number | null; contact_name: string | null;
  comments: string | null; utm_source: string | null; utm_campaign: string | null;
  date_create: string; date_modify: string | null; closedate: string | null; closed: boolean | null;
  contract_date: string | null;        // ხელშეკრულების გაფორმების თარიღი (YYYY-MM-DD)
  contract_cancel_date: string | null; // კონტრაქტის გაუქმების თარიღი
};

export type HistoryRow = { id: number; deal_id: number; stage_id: string; type_id: number | null; created_time: string; source?: string };
export type ProductRow = { row_id: number; deal_id: number; product_id: number | null; product_name: string | null; price: number | null; quantity: number | null; measure: string | null; sum: number | null };

export type Settings = {
  work_schedule: { days: number[]; start: string; end: string; tz_offset_min: number };
  cycle_start_group: Group;
  sync: { categories: number[]; since: string };
  source_groups: Record<string, string>;
  project_aliases: Record<string, string>;
  bitrix_portal_url: string;
};

export type Profile = { id: string; email: string; full_name: string; role: "admin" | "user"; modules: string[]; active: boolean };

export type AdminUser = Profile & { invited_at?: string; confirmed_at?: string; last_sign_in_at?: string; created_at?: string };

export type DealTask = {
  id: number; deal_id: number; kind: "24h" | "followup"; title: string | null; responsible_id: number | null;
  status: number | null; created_at: string | null; deadline: string | null; closed_at: string | null;
};

export type SalesData = {
  deals: Deal[]; stages: Stage[]; history: HistoryRow[]; products: ProductRow[]; tasks: DealTask[];
  settings: Settings; holidays: string[]; fieldMap: { key: string; field_code: string | null; label_ka: string }[];
};

export const MODULES = [
  { key: "sales", name: "გაყიდვები", enabled: true },
  { key: "marketing", name: "მარკეტინგი", enabled: false },
  { key: "finance", name: "ფინანსები", enabled: false },
];
