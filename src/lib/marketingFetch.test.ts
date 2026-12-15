import { beforeEach, describe, expect, it, vi } from "vitest";
import { MARKETING_PAGE_CAP } from "./marketingDeals";

type PageCall = {
  args: Record<string, unknown>;
  order: { column: string; ascending: boolean } | null;
  range: [number, number] | null;
};

const h = vi.hoisted(() => ({
  mode: "paged" as "paged" | "forever",
  total: 1500,
  calls: [] as PageCall[],
}));

function demographicsPayload(args: Record<string, unknown>) {
  const block = {
    total: 2,
    filled: 1,
    mapped: 1,
    unknown: 1,
    unmatched: 0,
    rows: [{ label: "საქართველო", kind: "country", count: 1, sold: 0 }],
  };
  return {
    meta: { from: args.p_from, to: args.p_to, date_mode: args.p_date_mode },
    citizenship: block,
    country: block,
    citizenship_sold: block,
    country_sold: block,
  };
}

function pageRows(range: [number, number] | null): Record<string, unknown>[] {
  if (h.mode === "forever") {
    return Array.from({ length: 1000 }, (_, i) => ({ deal_id: (range?.[0] ?? 0) + i + 1 }));
  }
  const from = range?.[0] ?? 0;
  const to = range?.[1] ?? from + 999;
  const rows: Record<string, unknown>[] = [];
  for (let id = from + 1; id <= h.total && id <= to + 1; id++) rows.push({ deal_id: id });
  return rows;
}

vi.mock("./supabase", () => ({
  isDemo: false,
  siteUrl: () => "http://localhost/",
  supabase: {
    rpc(name: string, args: Record<string, unknown>) {
      const meta: PageCall = { args: { ...args, rpc: name }, order: null, range: null };
      const q: Record<string, unknown> = {};
      q.order = (column: string, opts?: { ascending?: boolean }) => {
        meta.order = { column, ascending: opts?.ascending !== false };
        return q;
      };
      q.range = (from: number, to: number) => {
        meta.range = [from, to];
        return q;
      };
      q.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
        h.calls.push(meta);
        const data = name === "marketing_demographics" ? demographicsPayload(args) : pageRows(meta.range);
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      };
      return q;
    },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { api } from "./api";

beforeEach(() => {
  h.mode = "paged";
  h.total = 1500;
  h.calls = [];
});

describe("marketing_deal_attribution გვერდდება 1000-ზე მეტ სტრიქონზე", () => {
  it("1500 სტრიქონს ორ გვერდად კრებს", async () => {
    const rows = await api.marketingDeals("2026-11-01", "2026-11-30", "created");
    expect(h.calls).toHaveLength(2);
    expect(h.calls.map((call) => call.range)).toEqual([[0, 999], [1000, 1999]]);
    expect(h.calls.every((call) => call.order?.column === "deal_id" && call.order.ascending)).toBe(true);
    expect(h.calls.every((call) => call.args.p_from === "2026-11-01" && call.args.p_to === "2026-11-30" && call.args.p_date_mode === "created" && call.args.rpc === "marketing_deal_attribution")).toBe(true);
    expect(rows).toHaveLength(1500);
    expect(rows[0]?.deal_id).toBe(1);
    expect(rows[1499]?.deal_id).toBe(1500);
    expect(new Set(rows.map((row) => row.deal_id)).size).toBe(1500);
  });

  it("ზუსტად 1000-ის შემდეგ ცარიელ გვერდზე ჩერდება", async () => {
    h.total = 1000;
    const rows = await api.marketingDeals("2026-12-01", "2026-12-31", "contract");
    expect(rows).toHaveLength(1000);
    expect(h.calls.map((call) => call.range)).toEqual([[0, 999], [1000, 1999]]);
    expect(h.calls[0]?.args.p_date_mode).toBe("contract");
  });

  it("სავსე გვერდების ლიმიტზე ჩერდება", async () => {
    h.mode = "forever";
    await expect(api.marketingDeals("2026-11-01", "2026-11-30", "created")).rejects.toThrow(/გვერდების ლიმიტი/);
    expect(h.calls).toHaveLength(MARKETING_PAGE_CAP);
    expect(h.calls[0]?.range).toEqual([0, 999]);
    expect(h.calls[MARKETING_PAGE_CAP - 1]?.range).toEqual([(MARKETING_PAGE_CAP - 1) * 1000, MARKETING_PAGE_CAP * 1000 - 1]);
  });
});

describe("marketing_demographics ერთი jsonb-ა", () => {
  it("არგუმენტებს გადასცემს და არ გვერდდება", async () => {
    const payload = await api.marketingDemographics("2026-11-01", "2026-11-30", "created");
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]?.args).toMatchObject({
      rpc: "marketing_demographics",
      p_from: "2026-11-01",
      p_to: "2026-11-30",
      p_date_mode: "created",
    });
    expect(h.calls[0]?.order).toBeNull();
    expect(h.calls[0]?.range).toBeNull();
    expect(payload.citizenship.total).toBe(2);
    expect(payload.citizenship.rows[0]).toEqual({ label: "საქართველო", kind: "country", count: 1, sold: 0 });
    expect(payload.citizenship_sold.total).toBe(2);
    expect(payload.meta).toEqual({ from: "2026-11-01", to: "2026-11-30", date_mode: "created" });
  });
});
