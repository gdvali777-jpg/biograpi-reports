// Client 360 View (მარკეტინგი). მონაცემი: RPC marketing_client360() — გაყიდვის 4 ეტაპზე მყოფი გარიგებები
// (UC_JZUOYF, UC_TDFF5K, UC_41XZPE, WON), ერთი სტრიქონი = ერთი გარიგება. საიტი აჯგუფებს კონტაქტის მიხედვით.
import { NO_PROJECT, normalizeProject } from "./brand";
import { channelGroup, displayChannelLabel, groupLabel, sourceChannel } from "./marketingChannels";
import { normalizeCitizenship, normalizeCountry } from "./marketingCitizenship";

export const CLIENT360_REPORT_KEY = "marketing_client360";
export const SALE_STAGE_IDS = ["UC_JZUOYF", "UC_TDFF5K", "UC_41XZPE", "WON"] as const;
export const STAGE_FALLBACK: Record<string, string> = {
  UC_JZUOYF: "დახარვეზებული ხელშეკრულება",
  UC_TDFF5K: "გადასამოწმებელი ხელშეკრულება",
  UC_41XZPE: "გადამოწმებული/პირველი ტრანში",
  WON: "დასრულება",
};
export const NOT_SET = "მითითებული არ არის";

export type Client360Payload = { pii: boolean; synced_at: string | null; payments_synced_at: string | null; rows: unknown[][] };

export type C360Deal = {
  dealId: number;
  contactId: number | null;
  clientKey: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  stageId: string;
  stage: string;
  project: string;
  building: string | null;
  block: string | null;
  floor: string | null;
  apartment: string | null;
  aptType: string;
  area: number | null;
  priceSqm: number | null;
  price: number;
  created: string | null;
  contract: string | null;
  responsible: string;
  sourceId: string | null;
  source: string;
  channel: string;
  channelGroup: string;
  infoChannel: string;
  utmSource: string;
  utmCampaign: string;
  campaign: string;
  country: string;
  citizenship: string;
  gender: string;
  employment: string;
  paid: number;
  lastPay: string | null;
  payments: number;
  /** ხელშეკრულების თარიღამდე, კალენდარული დღე (შექმნიდან). */
  leadDays: number | null;
};

const str = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
};
const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
export const round2 = (x: number) => Math.round(x * 100) / 100;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function parseClient360(payload: Client360Payload): C360Deal[] {
  return (payload.rows ?? []).map((r): C360Deal => {
    const dealId = num(r[0]) ?? 0;
    const contactId = num(r[1]);
    const stageId = str(r[5]) ?? "";
    const sourceId = str(r[19]);
    const sourceName = str(r[20]);
    const channelKey = sourceChannel(sourceId, sourceName, str(r[21]));
    const created = str(r[16])?.slice(0, 10) ?? null;
    const contract = str(r[17])?.slice(0, 10) ?? null;
    const project = normalizeProject(str(r[7]));
    const country = str(r[27]);
    const citizenship = str(r[28]);
    return {
      dealId,
      contactId,
      clientKey: contactId ? `c${contactId}` : `d${dealId}`,
      name: str(r[2]),
      phone: str(r[3]),
      email: str(r[4]),
      stageId,
      stage: str(r[6]) ?? STAGE_FALLBACK[stageId] ?? stageId,
      project: project === NO_PROJECT ? NOT_SET : project,
      building: str(r[8]),
      block: str(r[9]),
      floor: str(r[10]),
      apartment: str(r[11]),
      aptType: str(r[12]) ?? NOT_SET,
      area: num(r[13]),
      priceSqm: num(r[14]),
      price: round2(num(r[15]) ?? 0),
      created,
      contract,
      responsible: str(r[18]) ?? NOT_SET,
      sourceId,
      source: sourceName ?? NOT_SET,
      channel: displayChannelLabel(channelKey),
      channelGroup: groupLabel(channelGroup(channelKey)),
      infoChannel: str(r[22]) ?? NOT_SET,
      utmSource: str(r[23]) ?? NOT_SET,
      utmCampaign: str(r[25]) ?? NOT_SET,
      campaign: str(r[26]) ?? str(r[25]) ?? NOT_SET,
      country: country ? normalizeCountry(country).display : NOT_SET,
      citizenship: citizenship ? normalizeCitizenship(citizenship).display : NOT_SET,
      gender: str(r[29]) ?? NOT_SET,
      employment: str(r[30]) ?? NOT_SET,
      paid: round2(num(r[31]) ?? 0),
      lastPay: str(r[32])?.slice(0, 10) ?? null,
      payments: num(r[33]) ?? 0,
      leadDays: created && contract ? Math.max(0, daysBetween(created, contract)) : null,
    };
  });
}

export type C360Filters = {
  from: string;
  to: string;
  /** ხელშეკრულების თარიღის გარეშე გარიგებებიც (მხოლოდ მაშინ, როცა პერიოდი შეზღუდული არ არის). */
  withoutContract: boolean;
  project: string;
  responsible: string;
  channelGroup: string;
  stage: string;
  search: string;
};

export const DEFAULT_C360_FILTERS: C360Filters = { from: "", to: "", withoutContract: true, project: "", responsible: "", channelGroup: "", stage: "", search: "" };

export function filterDeals(deals: readonly C360Deal[], f: C360Filters): C360Deal[] {
  const q = f.search.trim().toLowerCase();
  const periodSet = !!(f.from || f.to);
  return deals.filter((d) => {
    if (!d.contract) {
      if (periodSet || !f.withoutContract) return false;
    } else {
      if (f.from && d.contract < f.from) return false;
      if (f.to && d.contract > f.to) return false;
    }
    if (f.project && d.project !== f.project) return false;
    if (f.responsible && d.responsible !== f.responsible) return false;
    if (f.channelGroup && d.channelGroup !== f.channelGroup) return false;
    if (f.stage && d.stageId !== f.stage) return false;
    if (q) {
      const hay = [d.dealId, d.contactId, d.name, d.phone, d.email, d.apartment, d.project].filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type C360Client = {
  key: string;
  contactId: number | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  deals: C360Deal[];
  value: number;
  paid: number;
  projects: string[];
  firstContract: string | null;
  lastContract: string | null;
  firstSource: string;
  firstChannel: string;
  responsible: string[];
  citizenship: string;
};

export function groupClients(deals: readonly C360Deal[]): C360Client[] {
  const map = new Map<string, C360Deal[]>();
  for (const d of deals) map.set(d.clientKey, [...(map.get(d.clientKey) ?? []), d]);
  return [...map.entries()].map(([key, list]) => {
    const sorted = [...list].sort((a, b) => (a.contract ?? a.created ?? "").localeCompare(b.contract ?? b.created ?? "") || a.dealId - b.dealId);
    const first = sorted[0];
    const dates = sorted.map((d) => d.contract).filter((x): x is string => !!x);
    const pick = <K extends "name" | "phone" | "email">(k: K) => sorted.map((d) => d[k]).find(Boolean) ?? null;
    return {
      key,
      contactId: first.contactId,
      name: pick("name"),
      phone: pick("phone"),
      email: pick("email"),
      deals: sorted,
      value: round2(sorted.reduce((s, d) => s + d.price, 0)),
      paid: round2(sorted.reduce((s, d) => s + d.paid, 0)),
      projects: [...new Set(sorted.map((d) => d.project))],
      firstContract: dates[0] ?? null,
      lastContract: dates[dates.length - 1] ?? null,
      firstSource: first.source,
      firstChannel: first.channel,
      responsible: [...new Set(sorted.map((d) => d.responsible))],
      citizenship: sorted.map((d) => d.citizenship).find((c) => c !== NOT_SET) ?? NOT_SET,
    };
  });
}

export type C360Summary = {
  clients: number;
  deals: number;
  value: number;
  paid: number;
  avgDeal: number;
  avgClient: number;
  repeatClients: number;
  repeatDeals: number;
  withoutContract: number;
  avgLeadDays: number | null;
  medianLeadDays: number | null;
};

export function summarize(deals: readonly C360Deal[]): C360Summary {
  const clients = groupClients(deals);
  const value = round2(deals.reduce((s, d) => s + d.price, 0));
  const paid = round2(deals.reduce((s, d) => s + d.paid, 0));
  const repeat = clients.filter((c) => c.deals.length > 1);
  const lead = deals.map((d) => d.leadDays).filter((x): x is number => x != null).sort((a, b) => a - b);
  return {
    clients: clients.length,
    deals: deals.length,
    value,
    paid,
    avgDeal: deals.length ? round2(value / deals.length) : 0,
    avgClient: clients.length ? round2(value / clients.length) : 0,
    repeatClients: repeat.length,
    repeatDeals: repeat.reduce((s, c) => s + c.deals.length, 0),
    withoutContract: deals.filter((d) => !d.contract).length,
    avgLeadDays: lead.length ? Math.round(lead.reduce((s, x) => s + x, 0) / lead.length) : null,
    medianLeadDays: lead.length ? lead[Math.floor((lead.length - 1) / 2)] : null,
  };
}

/** ჭრილები. `pii: true` — მნიშვნელობა მხოლოდ პერსონალური მონაცემების უფლებით მოდის. */
export const SLICES = [
  { key: "channelGroup", label: "არხების ჯგუფი" },
  { key: "channel", label: "არხი" },
  { key: "source", label: "წყარო" },
  { key: "infoChannel", label: "რა არხით გაიგო" },
  { key: "campaign", label: "კამპანია" },
  { key: "utmSource", label: "UTM წყარო" },
  { key: "project", label: "პროექტი" },
  { key: "aptType", label: "ბინის ტიპი" },
  { key: "priceBand", label: "ფასის დიაპაზონი" },
  { key: "stage", label: "ეტაპი" },
  { key: "responsible", label: "პასუხისმგებელი" },
  { key: "month", label: "ხელშეკრულების თვე" },
  { key: "leadBand", label: "ხელშეკრულებამდე დრო" },
  { key: "clientType", label: "ახალი / განმეორებითი" },
  { key: "citizenship", label: "მოქალაქეობა", pii: true },
  { key: "country", label: "ქვეყანა", pii: true },
  { key: "gender", label: "სქესი", pii: true },
  { key: "employment", label: "დასაქმება", pii: true },
] as const;

export type SliceKey = (typeof SLICES)[number]["key"];

export function priceBand(price: number): string {
  if (!price) return NOT_SET;
  if (price < 50_000) return "< 50 000 $";
  if (price < 100_000) return "50–100 ათასი $";
  if (price < 150_000) return "100–150 ათასი $";
  if (price < 250_000) return "150–250 ათასი $";
  return "≥ 250 000 $";
}

export function leadBand(days: number | null): string {
  if (days == null) return NOT_SET;
  if (days <= 7) return "≤ 7 დღე";
  if (days <= 30) return "8–30 დღე";
  if (days <= 90) return "31–90 დღე";
  if (days <= 180) return "91–180 დღე";
  return "> 180 დღე";
}

const BAND_ORDER: Partial<Record<SliceKey, string[]>> = {
  priceBand: ["< 50 000 $", "50–100 ათასი $", "100–150 ათასი $", "150–250 ათასი $", "≥ 250 000 $", NOT_SET],
  leadBand: ["≤ 7 დღე", "8–30 დღე", "31–90 დღე", "91–180 დღე", "> 180 დღე", NOT_SET],
  stage: Object.values(STAGE_FALLBACK),
};

export function sliceValue(d: C360Deal, key: SliceKey, repeatKeys: ReadonlySet<string>): string {
  switch (key) {
    case "priceBand": return priceBand(d.price);
    case "leadBand": return leadBand(d.leadDays);
    case "month": return d.contract ? d.contract.slice(0, 7) : NOT_SET;
    case "clientType": return repeatKeys.has(d.clientKey) ? "განმეორებითი (2+ გარიგება)" : "ერთი გარიგება";
    default: return d[key] || NOT_SET;
  }
}

export type SliceRow = { label: string; clients: number; deals: number; value: number; paid: number; avgDeal: number; share: number; paidShare: number | null };

export function sliceBy(deals: readonly C360Deal[], key: SliceKey): SliceRow[] {
  const counts = new Map<string, number>();
  for (const d of deals) counts.set(d.clientKey, (counts.get(d.clientKey) ?? 0) + 1);
  const repeatKeys = new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  const total = deals.reduce((s, d) => s + d.price, 0);
  const map = new Map<string, { clients: Set<string>; deals: number; value: number; paid: number }>();
  for (const d of deals) {
    const label = sliceValue(d, key, repeatKeys);
    const x = map.get(label) ?? { clients: new Set<string>(), deals: 0, value: 0, paid: 0 };
    x.clients.add(d.clientKey);
    x.deals += 1;
    x.value += d.price;
    x.paid += d.paid;
    map.set(label, x);
  }
  const rows = [...map.entries()].map(([label, x]): SliceRow => ({
    label,
    clients: x.clients.size,
    deals: x.deals,
    value: round2(x.value),
    paid: round2(x.paid),
    avgDeal: x.deals ? round2(x.value / x.deals) : 0,
    share: total ? x.value / total : 0,
    paidShare: x.value ? x.paid / x.value : null,
  }));
  const order = BAND_ORDER[key];
  if (key === "month") return rows.sort((a, b) => (a.label === NOT_SET ? 1 : b.label === NOT_SET ? -1 : a.label.localeCompare(b.label)));
  if (order) return rows.sort((a, b) => idx(order, a.label) - idx(order, b.label));
  return rows.sort((a, b) => b.value - a.value || b.deals - a.deals || a.label.localeCompare(b.label, "ka"));
}

function idx(order: string[], label: string): number {
  const i = order.indexOf(label);
  return i < 0 ? order.length : i;
}

export function uniqueValues(deals: readonly C360Deal[], get: (d: C360Deal) => string): string[] {
  return [...new Set(deals.map(get))].sort((a, b) => a.localeCompare(b, "ka"));
}

/** სადემონსტრაციო რეჟიმი: გამოგონილი კლიენტები (არც ერთი რეალური სახელი). */
export function demoClient360Payload(): Client360Payload {
  const projects = ["HISNI", "SAKENI", "MATIANI"];
  const people = ["მენეჯერი 1", "მენეჯერი 2", "მენეჯერი 3", "მენეჯერი 4"];
  const sources: [string, string, string][] = [
    ["UC_FB", "Facebook", "Facebook"], ["WEB", "ვებგვერდი", "Google"], ["CALL", "შემომავალი ზარი", "მეგობარი"],
    ["15", "ბროკერი", "ბროკერი"], ["1", "ოფისში მოსვლა", "ბანერი"],
  ];
  const types = ["1 საძინებელი", "2 საძინებელი", "სტუდიო", "3 საძინებელი"];
  const rows: unknown[][] = [];
  for (let i = 0; i < 60; i++) {
    const contact = 5000 + (i % 47);
    const [sid, sname, info] = sources[i % sources.length];
    const stage = SALE_STAGE_IDS[i % 4];
    const month = String(1 + (i % 12)).padStart(2, "0");
    const day = String(1 + (i % 27)).padStart(2, "0");
    const contract = i % 13 === 5 ? null : `2026-${month}-${day}`;
    const createdMonth = String(Math.max(1, 1 + (i % 12) - (i % 4))).padStart(2, "0");
    const area = 40 + (i % 9) * 11;
    const sqm = 1150 + (i % 5) * 140;
    const price = area * sqm;
    rows.push([
      91000 + i, contact, `კლიენტი ${contact - 4999}`, `5${String(990000 + contact).slice(-8)}`, null,
      stage, STAGE_FALLBACK[stage], projects[i % 3], "კორპუსი", String(1 + (i % 3)), String(3 + (i % 14)), String(100 + i),
      types[i % 4], area, sqm, price, `2026-${createdMonth}-02`, contract, people[i % 4], sid, sname, null, info,
      i % 2 ? "facebook" : "google", "cpc", i % 2 ? "winter_sale" : "brand", i % 2 ? "Winter Sale 2026" : null,
      i % 5 ? "საქართველო" : "გერმანია", i % 5 ? "საქართველო" : "გერმანია", i % 3 ? "მამრობითი" : "მდედრობითი",
      i % 4 ? "დასაქმებული" : "მეწარმე", Math.round(price * (stage === "WON" ? 1 : 0.15 + (i % 5) * 0.1)), contract, 1 + (i % 6),
    ]);
  }
  return { pii: true, synced_at: new Date().toISOString(), payments_synced_at: new Date().toISOString(), rows };
}
