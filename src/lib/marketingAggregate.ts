import { normalizeProject } from "./brand";
import { stageLabel as liveStageLabel, type StageNameMap } from "./digitalSales";
import { weekOf } from "./overviewWeekly";
import { normalizeCitizenship, normalizeCountry, summarizeNorm, type NormSummary } from "./marketingCitizenship";
import { CHANNEL_ORDER, channelLabel, groupLabel, type ChannelKey } from "./marketingChannels";
import { isMarketingCallback, type MarketingDeal } from "./marketingDeals";
import { shortDay } from "./marketingPeriod";

/** ვიწრო ეკრანზე ღერძის წარწერა ბარს არ ჭამს. */
export function clipAxisLabel(label: string, max = 8): string {
  const text = label.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1))}…`;
}

export function ratio(part: number, whole: number): number | null {
  if (!whole) return null;
  return part / whole;
}

export type DealStatus = "sold" | "lost" | "waitlist" | "cancelled" | "open";

/** დანაყოფი: გაუქმება და მომლოდინე წაგებულსა და გაყიდვას წინ უსწრებს. */
export function dealStatus(deal: Pick<MarketingDeal, "is_sold" | "is_lost" | "is_waitlist" | "is_cancelled">): DealStatus {
  if (deal.is_cancelled) return "cancelled";
  if (deal.is_waitlist === true) return "waitlist";
  if (deal.is_sold) return "sold";
  if (deal.is_lost) return "lost";
  return "open";
}

export function soldCount(deals: readonly MarketingDeal[]): number {
  return deals.reduce((sum, deal) => sum + (dealStatus(deal) === "sold" ? 1 : 0), 0);
}

/** ხელშეკრულების თარიღით გაყიდვა — ერთი წესი მთელ პორტალში (GD 18.12.2026):
 *  4 გაყიდვის ეტაპიდან ერთ-ერთი, ან შემდეგ გაუქმებული (30). გაუქმება გაყიდვას არ აკლებს.
 *  ბინის ცვლილება (31) არ ითვლება — ახალი გარიგებაა გაყიდვა (ორმაგი დათვლა რომ არ მოხდეს). */
export function isContractSold(deal: Pick<MarketingDeal, "is_sold" | "is_lost" | "is_waitlist" | "is_cancelled" | "stage_id">): boolean {
  return dealStatus(deal) === "sold" || deal.stage_id === "30";
}

export function contractSoldCount(deals: readonly MarketingDeal[]): number {
  return deals.reduce((sum, deal) => sum + (isContractSold(deal) ? 1 : 0), 0);
}

export function contractRevenue(deals: readonly MarketingDeal[]): number {
  return deals.reduce((sum, deal) => sum + (isContractSold(deal) && deal.price ? deal.price : 0), 0);
}

export function statusPartitionSums(deals: readonly MarketingDeal[]): boolean {
  const totals = countStatus(deals);
  return totals.sold + totals.lost + totals.waitlist + totals.cancelled + totals.open === totals.leads;
}

/** მხოლოდ კოჰორტის გაყიდვა / ლიდი. ხელშეკრულების გაყიდვა აქ არ შედის. */
export function cohortLeadToSold(created: readonly MarketingDeal[]): number | null {
  return ratio(soldCount(created), created.length);
}

export type StatusTotals = {
  leads: number;
  sold: number;
  lost: number;
  waitlist: number;
  cancelled: number;
  open: number;
  booked: number;
  currentlyBooked: number;
  trash: number;
  digital: number;
  excluded: number;
  revenue: number;
};

export function countStatus(deals: readonly MarketingDeal[]): StatusTotals {
  const out: StatusTotals = {
    leads: deals.length, sold: 0, lost: 0, waitlist: 0, cancelled: 0, open: 0,
    booked: 0, currentlyBooked: 0, trash: 0, digital: 0, excluded: 0, revenue: 0,
  };
  for (const deal of deals) {
    out[dealStatus(deal)] += 1;
    if (deal.is_booked) out.booked += 1;
    if (deal.is_currently_booked) out.currentlyBooked += 1;
    if (deal.is_trash) out.trash += 1;
    if (deal.is_digital) out.digital += 1;
    if (deal.is_excluded) out.excluded += 1;
    if (dealStatus(deal) === "sold" && deal.price) out.revenue += deal.price;
  }
  return out;
}

export type ChannelLine = {
  key: string;
  label: string;
  groupLabel: string;
  sub: boolean;
  /** website = ყველა უკუკავშირი website-შია; cross = ნაწილი სხვა არხშია. ჯამში არც ერთი არ ემატება. */
  anchor: "channel" | "website" | "cross";
  leads: number;
  booked: number;
  cohortSold: number;
  contractSold: number;
  revenue: number;
  leadToBooked: number | null;
  leadToSold: number | null;
};

type Acc = { leads: number; booked: number; cohortSold: number; contractSold: number; revenue: number };

function blankAcc(): Acc {
  return { leads: 0, booked: 0, cohortSold: 0, contractSold: 0, revenue: 0 };
}

function lineFrom(key: string, acc: Acc, sub: boolean, anchor: ChannelLine["anchor"] = "channel"): ChannelLine {
  return {
    key,
    label: sub ? "მათ შორის უკუკავშირი" : channelLabel(key),
    groupLabel: sub ? "" : groupLabel(key),
    sub,
    anchor,
    leads: acc.leads,
    booked: acc.booked,
    cohortSold: acc.cohortSold,
    contractSold: acc.contractSold,
    revenue: acc.revenue,
    leadToBooked: ratio(acc.booked, acc.leads),
    leadToSold: ratio(acc.cohortSold, acc.leads),
  };
}

export function buildChannels(created: readonly MarketingDeal[], contract: readonly MarketingDeal[]): ChannelLine[] {
  const byKey = new Map<string, Acc>();
  const touch = (key: string) => {
    let row = byKey.get(key);
    if (!row) {
      row = blankAcc();
      byKey.set(key, row);
    }
    return row;
  };
  const callback = blankAcc();
  let callbackOutside = false;
  const noteCallback = (deal: MarketingDeal, kind: "created" | "contract") => {
    if (!isMarketingCallback(deal)) return;
    if ((deal.attr_platform || "unknown") !== "website") callbackOutside = true;
    if (kind === "contract") {
      if (isContractSold(deal)) callback.contractSold += 1;
      return;
    }
    callback.leads += 1;
    if (deal.is_booked) callback.booked += 1;
    if (dealStatus(deal) === "sold") {
      callback.cohortSold += 1;
      if (deal.price) callback.revenue += deal.price;
    }
  };
  for (const deal of created) {
    const key = deal.attr_platform || "unknown";
    const row = touch(key);
    row.leads += 1;
    if (deal.is_booked) row.booked += 1;
    if (dealStatus(deal) === "sold") {
      row.cohortSold += 1;
      if (deal.price) row.revenue += deal.price;
    }
    noteCallback(deal, "created");
  }
  for (const deal of contract) {
    const key = deal.attr_platform || "unknown";
    if (isContractSold(deal)) touch(key).contractSold += 1;
    noteCallback(deal, "contract");
  }
  const ordered = [
    ...CHANNEL_ORDER.filter((key) => byKey.has(key)),
    ...[...byKey.keys()].filter((key) => !CHANNEL_ORDER.includes(key as ChannelKey)).sort(),
  ];
  const showCallback = callback.leads + callback.booked + callback.cohortSold + callback.contractSold > 0;
  const callbackLine = lineFrom("callback", callback, true, callbackOutside ? "cross" : "website");
  const lines: ChannelLine[] = [];
  for (const key of ordered) {
    lines.push(lineFrom(key, byKey.get(key) ?? blankAcc(), false));
    if (showCallback && !callbackOutside && key === "website") lines.push(callbackLine);
  }
  if (showCallback && (callbackOutside || !ordered.includes("website"))) lines.push(callbackLine);
  return lines;
}

export const CALLBACK_FOOTNOTE_LABEL = "მათ შორის უკუკავშირი (ვებსაიტი)";

/** უკუკავშირი ვებსაიტის რიგის ქვეშ დგას. ვებსაიტი რომ არ არის, ცალკე სქოლიოა და ბოლო არხს არ ეკვრის. */
export function placeCallbackRow(parents: readonly ChannelLine[], sub: ChannelLine | undefined): { rows: ChannelLine[]; footnote: ChannelLine | null } {
  if (!sub) return { rows: [...parents], footnote: null };
  const websiteAt = parents.findIndex((line) => line.key === "website");
  if (websiteAt >= 0) {
    const rows = [...parents];
    rows.splice(websiteAt + 1, 0, sub);
    return { rows, footnote: null };
  }
  return { rows: [...parents], footnote: { ...sub, label: CALLBACK_FOOTNOTE_LABEL } };
}

export function sumChannelLines(lines: readonly ChannelLine[]): Pick<ChannelLine, "leads" | "booked" | "cohortSold" | "contractSold" | "revenue"> {
  return lines.filter((line) => !line.sub).reduce((sum, line) => ({
    leads: sum.leads + line.leads,
    booked: sum.booked + line.booked,
    cohortSold: sum.cohortSold + line.cohortSold,
    contractSold: sum.contractSold + line.contractSold,
    revenue: sum.revenue + line.revenue,
  }), { leads: 0, booked: 0, cohortSold: 0, contractSold: 0, revenue: 0 });
}

export type FunnelModel = {
  leads: number;
  booked: number;
  cohortSold: number;
  contractSold: number;
  leadToBooked: number | null;
  leadToSold: number | null;
  bookedToSold: number | null;
  lost: number;
  trash: number;
  waitlist: number;
  cancelled: number;
  open: number;
  dropToBooked: number;
  dropToSold: number;
};

export function buildFunnel(created: readonly MarketingDeal[], contract: readonly MarketingDeal[]): FunnelModel {
  const totals = countStatus(created);
  const cohortSold = totals.sold;
  return {
    leads: totals.leads,
    booked: totals.booked,
    cohortSold,
    contractSold: contractSoldCount(contract),
    leadToBooked: ratio(totals.booked, totals.leads),
    leadToSold: ratio(cohortSold, totals.leads),
    bookedToSold: ratio(cohortSold, totals.booked),
    lost: totals.lost,
    trash: totals.trash,
    waitlist: totals.waitlist,
    cancelled: totals.cancelled,
    open: totals.open,
    dropToBooked: Math.max(0, totals.leads - totals.booked),
    dropToSold: Math.max(0, totals.booked - cohortSold),
  };
}

export type ProductLine = {
  project: string;
  leads: number;
  booked: number;
  cohortSold: number;
  contractSold: number;
  revenue: number;
  leadToSold: number | null;
};

export function buildProducts(created: readonly MarketingDeal[], contract: readonly MarketingDeal[]): ProductLine[] {
  const map = new Map<string, ProductLine>();
  const touch = (project: string) => {
    let row = map.get(project);
    if (!row) {
      row = { project, leads: 0, booked: 0, cohortSold: 0, contractSold: 0, revenue: 0, leadToSold: null };
      map.set(project, row);
    }
    return row;
  };
  for (const deal of created) {
    const row = touch(normalizeProject(deal.project_raw));
    row.leads += 1;
    if (deal.is_booked) row.booked += 1;
    if (dealStatus(deal) === "sold") {
      row.cohortSold += 1;
      if (deal.price) row.revenue += deal.price;
    }
  }
  for (const deal of contract) {
    if (!isContractSold(deal)) continue;
    touch(normalizeProject(deal.project_raw)).contractSold += 1;
  }
  return [...map.values()]
    .map((row) => ({ ...row, leadToSold: ratio(row.cohortSold, row.leads) }))
    .sort((a, b) => b.leads - a.leads || a.project.localeCompare(b.project, "ka"));
}

export type ReasonLine = { stageId: string; label: string; count: number };

function reasonLabel(stageId: string, stages?: StageNameMap): string {
  return liveStageLabel(stageId === "—" ? "" : stageId, stages);
}

export type RefusalModel = {
  lost: ReasonLine[];
  lostTotal: number;
  trash: number;
  cancelled: ReasonLine[];
  cancelledTotal: number;
  waitlist: number;
};

export function buildRefusal(created: readonly MarketingDeal[], stages?: StageNameMap): RefusalModel {
  const lost = new Map<string, number>();
  const cancelled = new Map<string, number>();
  let trash = 0;
  let waitlist = 0;
  for (const deal of created) {
    const stageId = (deal.stage_id ?? "").trim() || "—";
    const status = dealStatus(deal);
    if (status === "waitlist") {
      waitlist += 1;
      continue;
    }
    if (status === "cancelled") {
      cancelled.set(stageId, (cancelled.get(stageId) ?? 0) + 1);
      continue;
    }
    if (status === "lost") {
      lost.set(stageId, (lost.get(stageId) ?? 0) + 1);
      if (deal.is_trash) trash += 1;
    }
  }
  const toLines = (map: Map<string, number>) => [...map.entries()]
    .map(([stageId, count]) => ({ stageId, label: reasonLabel(stageId, stages), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ka"));
  const lostLines = toLines(lost);
  return {
    lost: lostLines,
    lostTotal: lostLines.reduce((sum, row) => sum + row.count, 0),
    trash,
    cancelled: toLines(cancelled),
    cancelledTotal: [...cancelled.values()].reduce((sum, count) => sum + count, 0),
    waitlist,
  };
}

export function calendarDay(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(value) && value.length === 10) return value;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed + 4 * 3600_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string | null | undefined, to: string | null | undefined): number | null {
  const start = calendarDay(from);
  const end = calendarDay(to);
  if (!start || !end) return null;
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const days = Math.round((b - a) / 86400000);
  return days >= 0 ? days : null;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export type SpeedBucket = { key: string; label: string; count: number; shareOfLeads: number | null; shareOfSold: number | null };

export type LifecycleChannel = {
  key: string;
  label: string;
  leads: number;
  cohortSold: number;
  waitlist: number;
  avgCycle: number | null;
  medianCycle: number | null;
  avgToBook: number | null;
  medianToBook: number | null;
};

export type LifecycleModel = {
  avgCycle: number | null;
  medianCycle: number | null;
  avgToBook: number | null;
  medianToBook: number | null;
  waitlist: number;
  soldWithoutDates: number;
  channels: LifecycleChannel[];
  speeds: SpeedBucket[];
};

const SPEED = [
  { key: "d0", label: "0–7 დღე", min: 0, max: 7 },
  { key: "d8", label: "8–14 დღე", min: 8, max: 14 },
  { key: "d15", label: "15–21 დღე", min: 15, max: 21 },
  { key: "d22", label: "22+ დღე", min: 22, max: Number.POSITIVE_INFINITY },
];

export function buildLifecycle(created: readonly MarketingDeal[]): LifecycleModel {
  const cycles: number[] = [];
  const books: number[] = [];
  const byKey = new Map<string, { cycles: number[]; books: number[]; leads: number; cohortSold: number; waitlist: number }>();
  let waitlist = 0;
  let soldWithoutDates = 0;
  const speedCounts = new Map(SPEED.map((bucket) => [bucket.key, 0]));
  for (const deal of created) {
    const key = deal.attr_platform || "unknown";
    let row = byKey.get(key);
    if (!row) {
      row = { cycles: [], books: [], leads: 0, cohortSold: 0, waitlist: 0 };
      byKey.set(key, row);
    }
    row.leads += 1;
    const status = dealStatus(deal);
    if (status === "waitlist") {
      waitlist += 1;
      row.waitlist += 1;
    }
    const toBook = daysBetween(deal.date_create_tbilisi, deal.booked_at);
    if (deal.is_booked && toBook != null) {
      books.push(toBook);
      row.books.push(toBook);
    }
    if (status !== "sold") continue;
    row.cohortSold += 1;
    const cycle = daysBetween(deal.date_create_tbilisi, deal.contract_date);
    if (cycle == null) {
      soldWithoutDates += 1;
      continue;
    }
    cycles.push(cycle);
    row.cycles.push(cycle);
    const bucket = SPEED.find((item) => cycle >= item.min && cycle <= item.max);
    if (bucket) speedCounts.set(bucket.key, (speedCounts.get(bucket.key) ?? 0) + 1);
  }
  const soldWithDays = cycles.length;
  const channels = [...byKey.entries()]
    .map(([key, row]) => ({
      key,
      label: channelLabel(key),
      leads: row.leads,
      cohortSold: row.cohortSold,
      waitlist: row.waitlist,
      avgCycle: average(row.cycles),
      medianCycle: median(row.cycles),
      avgToBook: average(row.books),
      medianToBook: median(row.books),
    }))
    .sort((a, b) => b.leads - a.leads || a.label.localeCompare(b.label, "ka"));
  return {
    avgCycle: average(cycles),
    medianCycle: median(cycles),
    avgToBook: average(books),
    medianToBook: median(books),
    waitlist,
    soldWithoutDates,
    channels,
    speeds: SPEED.map((bucket) => ({
      key: bucket.key,
      label: bucket.label,
      count: speedCounts.get(bucket.key) ?? 0,
      shareOfLeads: ratio(speedCounts.get(bucket.key) ?? 0, created.length),
      shareOfSold: ratio(speedCounts.get(bucket.key) ?? 0, soldWithDays),
    })),
  };
}

export type WeekPoint = { week: string; label: string; leads: number; cohortSold: number; waitlist: number };

export function buildWeekly(created: readonly MarketingDeal[]): WeekPoint[] {
  const map = new Map<string, WeekPoint>();
  const touch = (day: string) => {
    const week = weekOf(day);
    let row = map.get(week);
    if (!row) {
      row = { week, label: shortDay(week), leads: 0, cohortSold: 0, waitlist: 0 };
      map.set(week, row);
    }
    return row;
  };
  for (const deal of created) {
    if (!deal.date_create_tbilisi) continue;
    const row = touch(deal.date_create_tbilisi);
    row.leads += 1;
    if (dealStatus(deal) === "sold") row.cohortSold += 1;
    if (dealStatus(deal) === "waitlist") row.waitlist += 1;
  }
  return [...map.values()].sort((a, b) => (a.week < b.week ? -1 : 1));
}

export type DemoBlock = NormSummary;

export function buildCitizenship(created: readonly MarketingDeal[]): DemoBlock {
  return summarizeNorm(created.map((deal) => ({ raw: deal.demo_citizenship, sold: deal.is_sold })), normalizeCitizenship);
}

export function buildCountry(created: readonly MarketingDeal[]): DemoBlock {
  return summarizeNorm(created.map((deal) => ({ raw: deal.demo_country, sold: deal.is_sold })), normalizeCountry);
}


/* ---------- კამპანიის ძაბრი (GD 17.12.2026) ---------- */

export type CampaignLevel = "campaign" | "adset" | "ad";

export const NO_CAMPAIGN = "(კამპანიის გარეშე)";

export type CampaignLine = {
  key: string;
  name: string;
  campaign: string;
  platform: string;
  /** კამპანიის გარეშე დარჩენილი ლიდები (ზარი, ბროკერი და ა.შ.) — ცხრილის ბოლოს. */
  none: boolean;
  leads: number;
  /** ოდესმე აქტიური; null — მონაცემი ჯერ არ არის. */
  active: number | null;
  booked: number;
  cohortSold: number;
  contractSold: number;
  revenue: number;
  lost: number;
  trash: number;
  leadToActive: number | null;
  leadToBooked: number | null;
  bookedToSold: number | null;
  leadToSold: number | null;
  lostShare: number | null;
};

function campaignOf(deal: MarketingDeal): string | null {
  return deal.attr_campaign_name || deal.utm_campaign || deal.attr_campaign_id || deal.meta_campaign_id || null;
}

function levelKey(deal: MarketingDeal, level: CampaignLevel): { key: string; name: string; campaign: string; none: boolean } {
  const campaign = campaignOf(deal);
  if (!campaign) return { key: "\u0000none", name: NO_CAMPAIGN, campaign: NO_CAMPAIGN, none: true };
  if (level === "campaign") return { key: campaign, name: campaign, campaign, none: false };
  const adset = deal.meta_adset_name || deal.meta_adset_id || deal.utm_content || "(ადსეტი უცნობია)";
  if (level === "adset") return { key: `${campaign}\u0001${adset}`, name: adset, campaign, none: false };
  const ad = deal.meta_ad_name || deal.meta_ad_id || deal.utm_term || "(რეკლამა უცნობია)";
  return { key: `${campaign}\u0001${adset}\u0001${ad}`, name: `${adset} › ${ad}`, campaign, none: false };
}

/** ლიდი, ჯავშანი და კოჰორტის გაყიდვა — შექმნის თარიღით (created);
 *  „გაყიდული ხელშეკრულებით“ — ხელშეკრულების თარიღით (contract), ლიდებზე არ იყოფა. */
export function buildCampaigns(created: readonly MarketingDeal[], contract: readonly MarketingDeal[], level: CampaignLevel = "campaign"): CampaignLine[] {
  type Row = Omit<CampaignLine, "leadToActive" | "leadToBooked" | "bookedToSold" | "leadToSold" | "lostShare"> & { platforms: Map<string, number> };
  const activeKnown = created.length > 0 && created.every((deal) => deal.is_active !== undefined);
  const rows = new Map<string, Row>();
  const touch = (deal: MarketingDeal) => {
    const k = levelKey(deal, level);
    let row = rows.get(k.key);
    if (!row) {
      row = { key: k.key, name: k.name, campaign: k.campaign, none: k.none, platform: "", leads: 0, active: activeKnown ? 0 : null, booked: 0, cohortSold: 0, contractSold: 0, revenue: 0, lost: 0, trash: 0, platforms: new Map() };
      rows.set(k.key, row);
    }
    const platform = deal.attr_platform || "unknown";
    row.platforms.set(platform, (row.platforms.get(platform) ?? 0) + 1);
    return row;
  };
  for (const deal of created) {
    const row = touch(deal);
    row.leads += 1;
    if (row.active !== null && deal.is_active) row.active += 1;
    if (deal.is_booked) row.booked += 1;
    const status = dealStatus(deal);
    if (status === "sold") {
      row.cohortSold += 1;
      if (deal.price) row.revenue += deal.price;
    }
    if (deal.is_trash) row.trash += 1;
    else if (status === "lost") row.lost += 1;
  }
  for (const deal of contract) if (isContractSold(deal)) touch(deal).contractSold += 1;
  return [...rows.values()]
    .map(({ platforms, ...row }) => ({
      ...row,
      platform: channelLabel([...platforms.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "unknown"),
      leadToActive: row.active === null ? null : ratio(row.active, row.leads),
      leadToBooked: ratio(row.booked, row.leads),
      bookedToSold: ratio(row.cohortSold, row.booked),
      leadToSold: ratio(row.cohortSold, row.leads),
      lostShare: ratio(row.lost + row.trash, row.leads),
    }))
    .sort((a, b) => Number(a.none) - Number(b.none) || b.leads - a.leads || b.contractSold - a.contractSold || a.name.localeCompare(b.name, "ka"));
}

/** „გაყიდული ხელშეკრულებით“ — რამდენი ამ პერიოდის ლიდიდან და რამდენი ძველიდან. */
export function contractSoldSplit(contract: readonly MarketingDeal[], from: string, to: string): { fresh: number; older: number } {
  let fresh = 0;
  let older = 0;
  for (const deal of contract) {
    if (!isContractSold(deal)) continue;
    const day = deal.date_create_tbilisi;
    if (day && day >= from && day <= to) fresh += 1;
    else older += 1;
  }
  return { fresh, older };
}
