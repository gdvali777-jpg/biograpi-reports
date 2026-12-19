/** რეპორტების გამოყენების აღრიცხვა: რომელი გვერდი ითვლება და როგორ ჩანს ადმინთან. */

export type UsageByPath = { path: string; views: number; users: number; last: string | null };
export type UsageByUser = { user_id: string; name: string; email: string; active: boolean; views: number; last: string | null; top: string | null };
export type UsagePayload = { days: number; since: string | null; by_path: UsageByPath[]; by_user: UsageByUser[] };

const MODULES: Record<string, string> = {
  home: "მთავარი", sales: "გაყიდვები", marketing: "მარკეტინგი", finance: "ფინანსები", operations: "ოპერაციები", itcrm: "IT & CRM", admin: "ადმინისტრირება",
};
const TABS: Record<string, string> = {
  "sales/overview": "მიმოხილვა", "sales/funnel": "ფანელი", "sales/timing": "დრო", "sales/deals": "გარიგებები", "sales/report": "რეპორტი",
  "sales/cancellations": "გაუქმებები", "sales/changes": "ცვლილებები", "sales/contact_deals": "კონტაქტის გარიგებები", "sales/booking": "ჯავშნები",
  "sales/cold_leads": "Cold Leads", "marketing/digital": "Digital Sales", "itcrm/d1": "CRM ხარისხი", "itcrm/r1": "CRM ხარისხი · ველები",
  "itcrm/secd": "CRM ხარისხი · დილის სექციები", "itcrm/secc": "CRM ხარისხი · კონტაქტის სექციები", "itcrm/d3": "CRM ხარისხი · დუბლიკატები",
  "itcrm/apts": "ბინები: Bitrix24 ↔ საიტი",
};

/** მხოლოდ მოდული და ტაბი (/sales/funnel), დანარჩენი (id, ფილტრი) არ ინახება. ადმინის გვერდები არ ითვლება. */
export function usagePath(path: string): string | null {
  const seg = path.split("?")[0].split("/").filter(Boolean).slice(0, 2).map((s) => s.toLowerCase());
  if (!seg.length) return "/home";
  if (!MODULES[seg[0]] || seg[0] === "admin") return null;
  if (seg.some((s) => !/^[a-z0-9_-]{1,40}$/.test(s))) return null;
  return `/${seg.join("/")}`;
}

export function usageLabel(path: string): string {
  const seg = path.split("/").filter(Boolean);
  const mod = MODULES[seg[0]] ?? seg[0] ?? "";
  if (seg.length < 2) return mod;
  return `${mod} · ${TABS[`${seg[0]}/${seg[1]}`] ?? seg[1]}`;
}

export function parseUsage(raw: unknown): UsagePayload {
  const r = (raw ?? {}) as Partial<UsagePayload>;
  return {
    days: Number(r.days ?? 30),
    since: (r.since as string) ?? null,
    by_path: Array.isArray(r.by_path) ? r.by_path.map((x) => ({ path: String(x.path), views: Number(x.views) || 0, users: Number(x.users) || 0, last: x.last ?? null })) : [],
    by_user: Array.isArray(r.by_user) ? r.by_user.map((x) => ({ ...x, views: Number(x.views) || 0, active: x.active !== false })) : [],
  };
}
