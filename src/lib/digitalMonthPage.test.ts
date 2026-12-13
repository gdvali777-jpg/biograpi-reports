import { beforeEach, describe, expect, it, vi } from "vitest";

type PageCall = {
  args: Record<string, unknown>;
  order: { column: string; ascending: boolean } | null;
  range: [number, number] | null;
};

const h = vi.hoisted(() => ({
  mode: "paged" as "paged" | "forever",
  total: 1455,
  calls: [] as PageCall[],
}));

function pageRows(range: [number, number] | null): Record<string, unknown>[] {
  if (h.mode === "forever") {
    return Array.from({ length: 1000 }, (_, i) => ({ deal_id: (range?.[0] ?? 0) + i + 1, in_c: true, class_source: "digital", data_source: "snapshot" }));
  }
  const from = range?.[0] ?? 0;
  const to = range?.[1] ?? from + 999;
  const rows: Record<string, unknown>[] = [];
  for (let id = from + 1; id <= h.total && id <= to + 1; id++) {
    rows.push({ deal_id: id, in_c: id % 2 === 0, class_source: "digital", data_source: "snapshot" });
  }
  return rows;
}

vi.mock("./supabase", () => ({
  isDemo: false,
  siteUrl: () => "http://localhost/",
  supabase: {
    from() {
      const q: Record<string, unknown> = {};
      const chain = () => q;
      q.select = chain;
      q.eq = chain;
      q.order = chain;
      q.maybeSingle = () => Promise.resolve({
        data: { id: 11, is_reconstructed: true, cutoff_at: "2026-12-07T20:00:00Z" },
        error: null,
      });
      return q;
    },
    rpc(_name: string, args: Record<string, unknown>) {
      const meta: PageCall = { args: { ...args }, order: null, range: null };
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
        const rows = pageRows(meta.range);
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      };
      return q;
    },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { api } from "./api";

beforeEach(() => {
  h.mode = "paged";
  h.total = 1455;
  h.calls = [];
});

describe("digital_sales_month_deals გვერდდება 1000-ზე მეტ სტრიქონზე", () => {
  it("1455 სტრიქონს ორ გვერდად კრებს და არცერთს კარგავს", async () => {
    const packed = await api.digitalMonth("2026-11-01", false);
    expect(h.calls).toHaveLength(2);
    expect(h.calls.map((call) => call.range)).toEqual([[0, 999], [1000, 1999]]);
    expect(h.calls.every((call) => call.order?.column === "deal_id" && call.order.ascending === true)).toBe(true);
    expect(h.calls.every((call) => call.args.p_month === "2026-11-01" && call.args.p_live === false)).toBe(true);
    expect(packed.deals).toHaveLength(1455);
    expect(packed.deals[0]?.deal_id).toBe(1);
    expect(packed.deals[999]?.deal_id).toBe(1000);
    expect(packed.deals[1454]?.deal_id).toBe(1455);
    expect(new Set(packed.deals.map((row) => row.deal_id)).size).toBe(1455);
    expect(packed.meta.isReconstructed).toBe(true);
    expect(packed.meta.cutoffAt).toBe("2026-12-07T20:00:00Z");
  });

  it("ზუსტად 1000 სტრიქონის შემდეგ ცარიელ გვერდზე ჩერდება", async () => {
    h.total = 1000;
    const packed = await api.digitalMonth("2026-11-01", false);
    expect(packed.deals).toHaveLength(1000);
    expect(h.calls.map((call) => call.range)).toEqual([[0, 999], [1000, 1999]]);
    expect(packed.deals[999]?.deal_id).toBe(1000);
  });

  it("50 სავსე გვერდის შემდეგ ჩერდება და ჩუმად აღარ ჭრის", async () => {
    h.mode = "forever";
    await expect(api.digitalMonth("2026-11-01", false)).rejects.toThrow(/გვერდების ლიმიტი/);
    expect(h.calls).toHaveLength(50);
    expect(h.calls[0]?.range).toEqual([0, 999]);
    expect(h.calls[49]?.range).toEqual([49000, 49999]);
  });
});
