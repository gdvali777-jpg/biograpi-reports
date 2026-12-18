import { canSeeModule, canSeeReport, type AccessProfile } from "./domain";
import { isCallbackSource, isDigitalSource, isExcludedSource } from "./marketingChannels";

export const MARKETING_PAGE = 1000;
/** 50×1000 ფარავს ~25 ათას გარიგებას. ზღვარი უსასრულო ციკლს კეტავს. */
export const MARKETING_PAGE_CAP = 50;

export type MarketingDateMode = "created" | "contract";

export type MarketingDeal = {
  deal_id: number;
  date_create_tbilisi: string | null;
  stage_id: string | null;
  project_raw: string | null;
  contract_date: string | null;
  contract_cancel_date: string | null;
  price: number | null;
  source_id: string | null;
  source_name: string | null;
  info_channel: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  meta_ad_id: string | null;
  meta_lead_id: string | null;
  gclid: string | null;
  gbraid: string | null;
  attr_method: string | null;
  attr_platform: string | null;
  attr_campaign_id: string | null;
  attr_campaign_name: string | null;
  /** ადსეტის/რეკლამის სახელი (RPC აბრუნებს; ძველ პასუხში შეიძლება არ იყოს). */
  meta_adset_name?: string | null;
  meta_ad_name?: string | null;
  /** ოდესმე „აქტიურ მოლაპარაკებაზე“ ან შემდეგ (marketing_ever_active). `undefined` — ჯერ არ ვიცით. */
  is_active?: boolean;
  is_sold: boolean;
  /** ოდესმე დაჯავშნილი. Trash-ში მყოფისთვის false (GD 18.12.2026) — იხ. trash_was_booked. */
  is_booked: boolean;
  is_currently_booked: boolean;
  /** ახლა Trash-შია, მაგრამ ოდესმე დაჯავშნილი იყო — „Trash-ის გამო არ ჩაითვალა“ ქვეხაზისთვის. */
  trash_was_booked?: boolean;
  booked_at: string | null;
  is_lost: boolean;
  /** `undefined` — ძველი RPC ამ სვეტს არ აბრუნებს. */
  is_waitlist: boolean | undefined;
  is_cancelled: boolean;
  is_trash: boolean;
  is_digital: boolean;
  is_excluded: boolean;
  demo_country: string | null;
  demo_citizenship: string | null;
  demo_gender: string | null;
  demo_employment: string | null;
  /** `undefined` — ძველი RPC ამ სვეტს არ აბრუნებს. სერვერი უნულო იდენტიფიკატორებიდან ითვლის. */
  has_ad_id: boolean | undefined;
};

export function canOpenMarketingAnalytics(profile: AccessProfile | null | undefined): boolean {
  return canSeeModule(profile, "marketing") && canSeeReport(profile, "marketing_analytics");
}

function text(value: unknown): string | null {
  if (value == null) return null;
  const raw = String(value).trim();
  return raw ? raw : null;
}

function flag(value: unknown): boolean {
  return value === true || value === "true" || value === "t" || value === 1 || value === "1";
}

function optionalFlag(value: unknown): boolean | undefined {
  if (value == null) return undefined;
  return flag(value);
}

/** სვეტი რომ არ არის, `undefined` რჩება — ძველი RPC-ის ნიშანი, არა `false`. */
function optionalBool(value: unknown): boolean | undefined {
  if (value == null) return undefined;
  return flag(value);
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function day(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  return raw.slice(0, 10);
}

export function normalizeMarketingDeal(row: Record<string, unknown>): MarketingDeal {
  const sourceId = text(row.source_id);
  const info = text(row.info_channel);
  return {
    deal_id: Number(row.deal_id),
    date_create_tbilisi: day(row.date_create_tbilisi),
    stage_id: text(row.stage_id),
    project_raw: text(row.project_raw),
    contract_date: day(row.contract_date),
    contract_cancel_date: day(row.contract_cancel_date),
    price: num(row.price),
    source_id: sourceId,
    source_name: text(row.source_name),
    info_channel: info,
    utm_source: text(row.utm_source),
    utm_medium: text(row.utm_medium),
    utm_campaign: text(row.utm_campaign),
    utm_content: text(row.utm_content),
    utm_term: text(row.utm_term),
    meta_campaign_id: text(row.meta_campaign_id),
    meta_adset_id: text(row.meta_adset_id),
    meta_ad_id: text(row.meta_ad_id),
    meta_lead_id: text(row.meta_lead_id),
    gclid: text(row.gclid),
    gbraid: text(row.gbraid),
    attr_method: text(row.attr_method),
    attr_platform: text(row.attr_platform) ?? "unknown",
    attr_campaign_id: text(row.attr_campaign_id),
    attr_campaign_name: text(row.attr_campaign_name),
    meta_adset_name: text(row.meta_adset_name),
    meta_ad_name: text(row.meta_ad_name),
    is_sold: flag(row.is_sold),
    is_booked: flag(row.is_booked) && !flag(row.is_trash),
    trash_was_booked: flag(row.is_booked) && flag(row.is_trash),
    is_currently_booked: flag(row.is_currently_booked),
    booked_at: text(row.booked_at),
    is_lost: flag(row.is_lost),
    is_waitlist: optionalFlag(row.is_waitlist),
    is_cancelled: flag(row.is_cancelled),
    is_trash: flag(row.is_trash),
    is_digital: row.is_digital == null ? isDigitalSource(sourceId, info) : flag(row.is_digital),
    // fallback: მხოლოდ source_id = '14'. classifySource === 'excluded' არ გამოიყენება.
    is_excluded: row.is_excluded == null ? isExcludedSource(sourceId, info) : flag(row.is_excluded),
    demo_country: text(row.demo_country),
    demo_citizenship: text(row.demo_citizenship),
    demo_gender: text(row.demo_gender),
    demo_employment: text(row.demo_employment),
    has_ad_id: optionalBool(row.has_ad_id),
  };
}

export function isWebsiteCallback(deal: Pick<MarketingDeal, "attr_platform" | "source_id" | "source_name">): boolean {
  return deal.attr_platform === "website" && isCallbackSource(deal.source_id, deal.source_name);
}

/**
 * Digital Sales `digital_sales_class_source`: source `CALLBACK` ყოველთვის digital-ია,
 * attr_platform-ისგან დამოუკიდებლად. ნოე created = 8.
 */
export function isMarketingCallback(deal: Pick<MarketingDeal, "source_id" | "info_channel">): boolean {
  const id = (deal.source_id ?? "").trim();
  return id === "CALLBACK" && isDigitalSource(id, deal.info_channel);
}

const AD_ID_KEYS = ["meta_lead_id", "gclid", "gbraid", "meta_campaign_id", "meta_adset_id", "meta_ad_id"] as const;

/**
 * ერთი სარეკლამო იდენტიფიკატორი მაინც. ცარიელი გარიგება არხის ცხრილში არ ჩანს.
 * `has_ad_id` თუ ბულეანია, ის წყვეტს სტრიქონის წევრობას (PII-ს გარეშე იდები ნულდება).
 * `undefined` ძველი RPC-აა — ექვსი გასაღები რჩება.
 */
export function dealHasAdId(deal: Pick<MarketingDeal, (typeof AD_ID_KEYS)[number] | "has_ad_id">): boolean {
  if (typeof deal.has_ad_id === "boolean") return deal.has_ad_id;
  return AD_ID_KEYS.some((key) => Boolean(deal[key]?.trim()));
}

/** ცარიელი სია მიგრაციის ნიშანი არ არის. `is_waitlist` რომ აკლია, ძველი RPCაა. */
export function attributionFlagsReady(rows: readonly Pick<MarketingDeal, "is_waitlist">[]): boolean {
  return rows.every((row) => typeof row.is_waitlist === "boolean");
}

export function emptyMarketingDeal(id: number, patch: Partial<MarketingDeal> = {}): MarketingDeal {
  return {
    deal_id: id,
    date_create_tbilisi: null,
    stage_id: null,
    project_raw: null,
    contract_date: null,
    contract_cancel_date: null,
    price: null,
    source_id: null,
    source_name: null,
    info_channel: null,
    utm_source: null,
    utm_medium: null,
    utm_campaign: null,
    utm_content: null,
    utm_term: null,
    meta_campaign_id: null,
    meta_adset_id: null,
    meta_ad_id: null,
    meta_lead_id: null,
    gclid: null,
    gbraid: null,
    attr_method: "source",
    attr_platform: "unknown",
    attr_campaign_id: null,
    attr_campaign_name: null,
    is_sold: false,
    is_booked: false,
    is_currently_booked: false,
    booked_at: null,
    is_lost: false,
    is_waitlist: false,
    is_cancelled: false,
    is_trash: false,
    is_digital: false,
    is_excluded: false,
    demo_country: null,
    demo_citizenship: null,
    demo_gender: null,
    demo_employment: null,
    has_ad_id: undefined,
    ...patch,
  };
}
