// გაყიდვების ჩანართების ჯგუფები (19.12.2026). ბმულები იგივე რჩება: /sales/<ჩანართი>.
export type SalesGroupKey = "overview" | "deals" | "booking" | "leads";

export const SALES_GROUPS: { key: SalesGroupKey; label: string; tabs: string[] }[] = [
  { key: "overview", label: "მიმოხილვა", tabs: ["overview", "funnel", "timing"] },
  { key: "deals", label: "გარიგებები", tabs: ["deals", "report", "cancellations", "changes", "contact_deals"] },
  { key: "booking", label: "ჯავშანი / SLA", tabs: ["booking"] },
  { key: "leads", label: "ლიდები", tabs: ["cold_leads"] },
];

export type SalesGroupView<T extends string> = {
  groups: { key: SalesGroupKey; label: string; first: T }[];
  current: SalesGroupKey | null;
  /** მიმდინარე ჯგუფის ხილული ჩანართები. ერთჩანართიან ჯგუფში (ჯავშანი / SLA, ლიდები) ცარიელია — მეორე ზოლი არ ჩანს.
   *  მრავალჩანართიან ჯგუფში ზოლი ჩანს ერთი ხილული ჩანართის დროსაც, რომ რეპორტის სახელი ჩანდეს. */
  sub: [T, string][];
};

/** მხოლოდ ხილული ჩანართები ჯგუფდება; ჯგუფი, რომლის ჩანართიც მომხმარებელს არ უჩანს, არ ჩანს. ჯგუფის გარეშე ჩანართი ბოლო ჯგუფად რჩება. */
export function salesGroupView<T extends string>(visible: [T, string][], tab: string): SalesGroupView<T> {
  const label = new Map(visible.map(([k, l]) => [k as string, l]));
  const placed = new Set<string>();
  const built = SALES_GROUPS.map((g) => {
    const tabs = g.tabs.filter((t) => label.has(t));
    tabs.forEach((t) => placed.add(t));
    return { key: g.key, label: g.label, tabs, many: g.tabs.length > 1 };
  });
  const rest = visible.map(([k]) => k as string).filter((k) => !placed.has(k));
  if (rest.length) { const last = built[built.length - 1]; last.tabs.push(...rest); last.many = true; }
  const shown = built.filter((g) => g.tabs.length > 0);
  const cur = shown.find((g) => g.tabs.includes(tab)) ?? null;
  return {
    groups: shown.map((g) => ({ key: g.key, label: g.label, first: g.tabs[0] as T })),
    current: cur?.key ?? null,
    sub: cur && cur.many ? cur.tabs.map((t) => [t as T, label.get(t) ?? t]) : [],
  };
}
