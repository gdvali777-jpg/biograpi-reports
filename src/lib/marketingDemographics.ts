import { buildCitizenship, buildCountry, dealStatus } from "./marketingAggregate";
import type { NormKind, NormSummary } from "./marketingCitizenship";
import type { MarketingDateMode, MarketingDeal } from "./marketingDeals";

/** `marketing_demographics` jsonb-ის ერთი ბლოკი. fillRate და cvr კლიენტი თვლის. */
export type MarketingDemoCountRow = {
  label: string;
  kind: NormKind;
  count: number;
  sold: number;
};

export type MarketingDemoCountBlock = {
  total: number;
  filled: number;
  mapped: number;
  unknown: number;
  unmatched: number;
  rows: MarketingDemoCountRow[];
};

export type MarketingDemographicsPayload = {
  meta: { from: string | null; to: string | null; date_mode: string };
  citizenship: MarketingDemoCountBlock;
  country: MarketingDemoCountBlock;
  citizenship_sold: MarketingDemoCountBlock;
  country_sold: MarketingDemoCountBlock;
};

export type MarketingDemographicsView = {
  citizenship: NormSummary;
  country: NormSummary;
  citizenshipSold: NormSummary;
  countrySold: NormSummary;
};

const KINDS = new Set<NormKind>(["country", "unknown", "unmatched"]);

function fail(message: string): never {
  throw new Error(`marketing_demographics: ${message}`);
}

function count(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${label} რიცხვი არ არის`);
  return value;
}

function parseBlock(value: unknown, name: string): MarketingDemoCountBlock {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${name} ბლოკი აკლია`);
  const block = value as Record<string, unknown>;
  if (!Array.isArray(block.rows)) fail(`${name} სტრიქონები აკლია`);
  return {
    total: count(block.total, name),
    filled: count(block.filled, name),
    mapped: count(block.mapped, name),
    unknown: count(block.unknown, name),
    unmatched: count(block.unmatched, name),
    rows: block.rows.map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) fail(`${name} სტრიქონი არასწორია`);
      const item = row as Record<string, unknown>;
      const kind = item.kind;
      if (typeof item.label !== "string" || typeof kind !== "string" || !KINDS.has(kind as NormKind)) {
        fail(`${name} სტრიქონის სახეობა არასწორია`);
      }
      return {
        label: item.label,
        kind: kind as NormKind,
        count: count(item.count, name),
        sold: count(item.sold, name),
      };
    }),
  };
}

function dayOrNull(value: unknown): string | null {
  if (value == null || value === "") return null;
  return String(value).slice(0, 10);
}

/** RPC-ის jsonb → იგივე ფორმა, რასაც დემო რეჟიმი აბრუნებს. */
export function parseMarketingDemographics(data: unknown): MarketingDemographicsPayload {
  let value = data;
  if (typeof value === "string") {
    try { value = JSON.parse(value) as unknown; } catch { fail("პასუხი არ იკითხება"); }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("პასუხი ცარიელია");
  const raw = value as Record<string, unknown>;
  const meta = raw.meta && typeof raw.meta === "object" && !Array.isArray(raw.meta)
    ? raw.meta as Record<string, unknown>
    : {};
  return {
    meta: {
      from: dayOrNull(meta.from),
      to: dayOrNull(meta.to),
      date_mode: meta.date_mode == null ? "created" : String(meta.date_mode),
    },
    citizenship: parseBlock(raw.citizenship, "citizenship"),
    country: parseBlock(raw.country, "country"),
    citizenship_sold: parseBlock(raw.citizenship_sold, "citizenship_sold"),
    country_sold: parseBlock(raw.country_sold, "country_sold"),
  };
}

/** fillRate = filled/total (0-ზე null). cvr = sold/count (0-ზე null). რიგი უცვლელია. */
export function adaptDemoBlock(block: MarketingDemoCountBlock): NormSummary {
  return {
    total: block.total,
    filled: block.filled,
    fillRate: block.total ? block.filled / block.total : null,
    mapped: block.mapped,
    unknown: block.unknown,
    unmatched: block.unmatched,
    rows: block.rows.map((row) => ({
      label: row.label,
      kind: row.kind,
      count: row.count,
      sold: row.sold,
      cvr: row.count ? row.sold / row.count : null,
    })),
  };
}

export function adaptMarketingDemographics(payload: MarketingDemographicsPayload): MarketingDemographicsView {
  return {
    citizenship: adaptDemoBlock(payload.citizenship),
    country: adaptDemoBlock(payload.country),
    citizenshipSold: adaptDemoBlock(payload.citizenship_sold),
    countrySold: adaptDemoBlock(payload.country_sold),
  };
}

function summaryToBlock(summary: NormSummary): MarketingDemoCountBlock {
  return {
    total: summary.total,
    filled: summary.filled,
    mapped: summary.mapped,
    unknown: summary.unknown,
    unmatched: summary.unmatched,
    rows: summary.rows.map(({ label, kind, count, sold }) => ({ label, kind, count, sold })),
  };
}

/**
 * დემო რეჟიმი და პარიტეტის ტესტი: იგივე ოთხი ბლოკი, რასაც `marketing_demographics` აბრუნებს.
 * გაყიდული კოჰორტა `dealStatus === "sold"`-ია, სტრიქონის sold კი `is_sold`.
 */
export function demographicsFromDeals(
  rows: readonly MarketingDeal[],
  meta: { from: string | null; to: string | null; date_mode: MarketingDateMode | string },
): MarketingDemographicsPayload {
  const sold = rows.filter((deal) => dealStatus(deal) === "sold");
  return {
    meta: { from: meta.from, to: meta.to, date_mode: meta.date_mode },
    citizenship: summaryToBlock(buildCitizenship(rows)),
    country: summaryToBlock(buildCountry(rows)),
    citizenship_sold: summaryToBlock(buildCitizenship(sold)),
    country_sold: summaryToBlock(buildCountry(sold)),
  };
}
