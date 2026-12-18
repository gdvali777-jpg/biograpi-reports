// ფინანსები → „ვადაგადაცილებული პირველი ტრანშები“.
// მონაცემი: RPC finance_overdue_tranches(p_as_of) — Bitrix-ის სია 18 „განვადება“ (პირველი ტრანში) + სია 19 „ჩარიცხვები“ (გადახდილი).
// სერვერი აბრუნებს უკვე გაფილტრულ დილებს (ვადა 2026-ში და თარიღამდე, გაყიდვის 4 ეტაპი, დავალიანება > 1 USD);
// აქ ითვლება დავალიანება, დღეები, სტატუსი, ჯამები და პასუხისმგებლების ჭრილი.
import { normalizeProject, NO_PROJECT } from "./brand";

export const OVERDUE_REPORT_KEY = "finance_overdue_tranches";

export type OverdueStatus = "unpaid" | "partial";
export const OVERDUE_STATUS_LABEL: Record<OverdueStatus, string> = { unpaid: "გადაუხდელი", partial: "ნაწილობრივ" };

export type OverdueRow = {
  dealId: number;
  object: string;
  client: string | null;
  responsible: string;
  due: string; // YYYY-MM-DD
  days: number;
  payable: number;
  paid: number;
  debt: number;
  lastPay: string | null;
  status: OverdueStatus;
};

export type OverduePayload = { as_of: string; synced_at: string | null; rows: unknown[][] };

const num = (v: unknown) => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const round2 = (x: number) => Math.round(x * 100) / 100;

/** დღეები ორ YYYY-MM-DD თარიღს შორის (UTC, დროის სარტყლის გარეშე). */
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** „SAKENI რიწა 104“: პროექტი (ნორმალიზებული) + კორპუსი (პროდუქტის სახელი) + ბინა. */
export function objectLabel(projectRaw: string | null, building: string | null, apartment: string | null): string {
  const project = normalizeProject(projectRaw);
  return [project === NO_PROJECT ? "" : project, str(building), str(apartment)].filter(Boolean).join(" ") || "—";
}

/** RPC-ის სტრიქონი [deal_id, project_raw, building, apartment_no, client, responsible, due, payable, paid, last_pay]. */
export function parseOverdue(payload: OverduePayload): OverdueRow[] {
  return (payload.rows ?? []).map((r): OverdueRow => {
    const payable = round2(num(r[7]));
    const paid = round2(num(r[8]));
    const due = str(r[6]);
    return {
      dealId: num(r[0]),
      object: objectLabel(r[1] as string | null, r[2] as string | null, r[3] as string | null),
      client: str(r[4]) || null,
      responsible: str(r[5]) || "—",
      due,
      days: due ? daysBetween(due, payload.as_of) : 0,
      payable,
      paid,
      debt: round2(payable - paid),
      lastPay: str(r[9]) || null,
      status: paid > 0 ? "partial" : "unpaid",
    };
  }).sort((a, b) => b.days - a.days || b.debt - a.debt || a.dealId - b.dealId);
}

export type OverdueSummary = {
  deals: number;
  payable: number;
  paid: number;
  debt: number;
  unpaid: { deals: number; debt: number };
  partial: { deals: number; debt: number };
};

export function overdueSummary(rows: readonly OverdueRow[]): OverdueSummary {
  const out: OverdueSummary = { deals: 0, payable: 0, paid: 0, debt: 0, unpaid: { deals: 0, debt: 0 }, partial: { deals: 0, debt: 0 } };
  for (const r of rows) {
    out.deals += 1;
    out.payable += r.payable;
    out.paid += r.paid;
    out.debt += r.debt;
    out[r.status].deals += 1;
    out[r.status].debt += r.debt;
  }
  out.payable = round2(out.payable);
  out.paid = round2(out.paid);
  out.debt = round2(out.debt);
  out.unpaid.debt = round2(out.unpaid.debt);
  out.partial.debt = round2(out.partial.debt);
  return out;
}

export type ResponsibleRow = { name: string; deals: number; debt: number; share: number };

/** პასუხისმგებლების მიხედვით, დავალიანების კლებით; share = წილი ჯამურ დავალიანებაში (0–1). */
export function byResponsible(rows: readonly OverdueRow[]): ResponsibleRow[] {
  const total = rows.reduce((s, r) => s + r.debt, 0);
  const map = new Map<string, { deals: number; debt: number }>();
  for (const r of rows) {
    const x = map.get(r.responsible) ?? { deals: 0, debt: 0 };
    x.deals += 1;
    x.debt += r.debt;
    map.set(r.responsible, x);
  }
  return [...map.entries()]
    .map(([name, x]) => ({ name, deals: x.deals, debt: round2(x.debt), share: total ? x.debt / total : 0 }))
    .sort((a, b) => b.debt - a.debt || a.name.localeCompare(b.name, "ka"));
}

/** სადემონსტრაციო რეჟიმი: გამოგონილი დილები (არც ერთი რეალური სახელი). */
export function demoOverduePayload(asOf: string): OverduePayload {
  const rows: unknown[][] = [];
  const people = ["მენეჯერი 1", "მენეჯერი 2", "მენეჯერი 3"];
  const projects = ["HISNI", "SAKENI", "MOZAIKA", "CHANTANI"];
  for (let i = 0; i < 9; i++) {
    const payable = 800 + i * 1730.5;
    const paid = i % 3 === 0 ? 0 : Math.round(payable * (0.2 + i * 0.07) * 100) / 100;
    const day = String(2 + i * 3).padStart(2, "0");
    rows.push([90000 + i, projects[i % 4], "კორპუსი", String(100 + i), `კლიენტი ${i + 1}`, people[i % 3], `2026-11-${day}`, payable, paid, paid ? `2026-11-${day}` : null]);
  }
  return { as_of: asOf, synced_at: new Date().toISOString(), rows };
}
