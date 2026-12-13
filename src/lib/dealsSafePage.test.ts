import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_TIME_SALES_QUERY, defaultSalesQuery, salesQueryFromDays } from "./salesRange";

type Call = {
  table: string;
  head: boolean;
  limit?: number;
  range?: [number, number];
  inIds?: number[];
  gte?: [string, unknown];
  since?: unknown;
};

const h = vi.hoisted(() => ({
  mode: "ok" as "ok" | "stuck" | "forever" | "empty" | "stamp-error",
  seq: 0,
  rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
  calls: [] as Call[],
  dealInflight: 0,
  dealMax: 0,
  historyInflight: 0,
  historyMax: 0,
  idbSets: [] as { key: string; value: { stamp: string } }[],
}));

const FIRST = 5000;
const TOTAL = 2500;

function dealRows(after: number | null): { id: number }[] {
  if (h.mode === "empty") return [];
  if (h.mode === "stuck") {
    const id = after == null ? 10 : Number(after);
    return Array.from({ length: 1000 }, () => ({ id }));
  }
  if (h.mode === "forever") {
    const start = h.seq + 1;
    h.seq += 1000;
    return Array.from({ length: 1000 }, (_, i) => ({ id: start + i }));
  }
  const start = after == null ? FIRST : Number(after) + 1;
  const last = FIRST + TOTAL - 1;
  const rows: { id: number }[] = [];
  for (let id = start; id <= last && rows.length < 1000; id++) rows.push({ id });
  return rows;
}

function execute(meta: Call) {
  h.calls.push(meta);
  if (meta.head) {
    const count = meta.inIds ? 0 : meta.table === "deal_stage_history" ? 8000 : 0;
    return Promise.resolve({ count, data: null, error: null });
  }
  if (meta.limit === 1) {
    if (meta.table === "deal_stage_history") return Promise.resolve({ data: [{ id: 4242 }], error: null });
    if (meta.table === "deal_tasks") return Promise.resolve({ data: [{ synced_at: "2026-11-01T00:00:00Z" }], error: null });
    return Promise.resolve({ data: [], error: null });
  }
  if (meta.range && meta.table === "deal_stage_history" && !meta.inIds) {
    h.historyInflight++;
    h.historyMax = Math.max(h.historyMax, h.historyInflight);
    return Promise.resolve({ data: [], error: null }).then((value) => {
      h.historyInflight--;
      return value;
    });
  }
  return Promise.resolve({ data: [], error: null });
}

vi.mock("./supabase", () => ({
  isDemo: false,
  siteUrl: () => "http://localhost/",
  supabase: {
    from(table: string) {
      const meta: Call = { table, head: false };
      const q: Record<string, unknown> = {};
      q.select = (_cols: string, opts?: { head?: boolean }) => {
        meta.head = !!opts?.head;
        return q;
      };
      q.order = () => q;
      q.range = (a: number, b: number) => {
        meta.range = [a, b];
        return q;
      };
      q.limit = (n: number) => {
        meta.limit = n;
        return q;
      };
      q.in = (_col: string, ids: number[]) => {
        meta.inIds = ids.slice();
        return q;
      };
      q.gte = (col: string, value: unknown) => {
        meta.gte = [col, value];
        return q;
      };
      q.lte = () => q;
      q.gt = () => q;
      q.eq = () => q;
      q.maybeSingle = () => Promise.resolve({ data: null, error: null });
      q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => execute(meta).then(resolve, reject);
      return q;
    },
    rpc(name: string, args: Record<string, unknown>) {
      h.rpcCalls.push({ name, args: { ...args } });
      if (name === "deals_safe_stamp") {
        if (h.mode === "stamp-error") return Promise.resolve({ data: null, error: { message: "timeout" } });
        return Promise.resolve({ data: "2026-12-13T01:02:03Z", error: null });
      }
      if (name === "deals_safe_page") {
        h.dealInflight++;
        h.dealMax = Math.max(h.dealMax, h.dealInflight);
        const rows = dealRows(args.p_after_id == null ? null : Number(args.p_after_id));
        return Promise.resolve({ data: rows, error: null }).then((value) => {
          h.dealInflight--;
          return value;
        });
      }
      return Promise.resolve({ data: null, error: { message: "unknown" } });
    },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

vi.mock("./idbcache", () => ({
  idbGet: vi.fn(async () => null),
  idbSet: vi.fn(async (key: string, value: { stamp: string }) => { h.idbSets.push({ key, value }); }),
  idbDeletePrefix: vi.fn(async () => {}),
  idbClear: vi.fn(async () => {}),
}));

import { api } from "./api";

function pageCalls() {
  return h.rpcCalls.filter((call) => call.name === "deals_safe_page");
}

beforeEach(() => {
  h.mode = "ok";
  h.seq = 0;
  h.rpcCalls = [];
  h.calls = [];
  h.dealInflight = 0;
  h.dealMax = 0;
  h.historyInflight = 0;
  h.historyMax = 0;
  h.idbSets = [];
});

describe("deals_safe keyset და თარიღის ფანჯარა", () => {
  it("გვერდები id-ის კურსორით მიდის, ერთდროულად ერთი, და deals_safe ხედვას აღარ ეხება", async () => {
    const data = await api._loadSales(false, "sales:test", ALL_TIME_SALES_QUERY);
    const pages = pageCalls();
    expect(pages.map((call) => call.args.p_after_id)).toEqual([null, 5999, 6999]);
    expect(pages.every((call) => call.args.p_limit === 1000)).toBe(true);
    expect(pages.every((call) => call.args.p_from == null && call.args.p_to == null)).toBe(true);
    expect(data.deals).toHaveLength(TOTAL);
    expect(data.deals[0].id).toBe(FIRST);
    expect(data.deals[TOTAL - 1].id).toBe(FIRST + TOTAL - 1);
    expect(h.dealMax).toBe(1);
    expect(h.calls.some((call) => call.table === "deals_safe")).toBe(false);
    expect(h.historyMax).toBe(4);
    expect(h.calls.filter((call) => call.table === "deal_stage_history" && call.range && !call.inIds)).toHaveLength(8);
    expect(data.syncedAt).toBe("2026-12-13T01:02:03Z");
    expect(h.idbSets[0]?.value.stamp).toBe("2026-12-13T01:02:03Z|4242|2026-11-01T00:00:00Z");
    expect(h.rpcCalls.some((call) => call.name === "deals_safe_stamp")).toBe(true);
  });

  it("შტამპის შეცდომა deals_safe-ს კი არ კითხულობს და ქეშის ნიშანს x-ით ტოვებს", async () => {
    h.mode = "stamp-error";
    const data = await api._loadSales(false, "sales:stamp", ALL_TIME_SALES_QUERY);
    expect(data.syncedAt).toBeNull();
    expect(h.calls.some((call) => call.table === "deals_safe")).toBe(false);
    expect(h.idbSets[0]?.value.stamp.startsWith("x|")).toBe(true);
  });

  it("ნაგულისხმევი ჩატვირთვა მიმდინარე თვეს და ღია ჯავშანს ატარებს, შვილებს კი id-ებით", async () => {
    const before = defaultSalesQuery();
    const data = await api._loadSales(false, "sales:month");
    const after = defaultSalesQuery();
    const pages = pageCalls();
    expect(pages.length).toBeGreaterThan(0);
    expect([before.from, after.from]).toContain(pages[0].args.p_from);
    expect([before.to, after.to]).toContain(pages[0].args.p_to);
    expect(pages.every((call) => call.args.p_include_active_booked === true)).toBe(true);
    const child = h.calls.filter((call) => call.table === "deal_stage_history" && call.limit !== 1);
    expect(child.length).toBeGreaterThan(0);
    expect(child.every((call) => call.inIds && call.inIds.length > 0)).toBe(true);
    const seen = [...new Set(child.flatMap((call) => call.inIds ?? []))].sort((a, b) => a - b);
    expect(seen).toEqual(data.deals.map((row) => row.id).sort((a: number, b: number) => a - b));
    expect(child.every((call) => call.gte == null && call.since == null)).toBe(true);
  });

  it("არჩეული თვე RPC-ს იმ საზღვრებით ეგზავნება", async () => {
    const query = salesQueryFromDays("2026-11-01", "2026-11-30", true);
    await api._loadSales(false, "sales:nov", query);
    expect(pageCalls()[0].args).toMatchObject({
      p_from: "2026-11-01T00:00:00+04:00",
      p_to: "2026-11-30T23:59:59.999+04:00",
      p_include_active_booked: true,
      p_limit: 1000,
    });
  });

  it("ცარიელი ფანჯარა შვილ ცხრილებს აღარ კითხულობს", async () => {
    h.mode = "empty";
    const query = salesQueryFromDays("2026-12-01", "2026-12-31", true);
    const data = await api._loadSales(false, "sales:empty", query);
    expect(data.deals).toEqual([]);
    expect(h.calls.filter((call) => call.table === "deal_products")).toEqual([]);
    expect(h.calls.filter((call) => call.table === "deal_stage_history" && call.limit !== 1)).toEqual([]);
  });

  it("გასაღები თუ არ წაიწია, ციკლი ჩერდება", async () => {
    h.mode = "stuck";
    await expect(api._loadSales(false, "sales:stuck", ALL_TIME_SALES_QUERY)).rejects.toThrow(/გვერდის გასაღები/);
    expect(h.dealMax).toBe(1);
    expect(pageCalls().length).toBe(2);
  });

  it("სავსე გვერდების ლიმიტს არ ცდება", async () => {
    h.mode = "forever";
    await expect(api._loadSales(false, "sales:cap", ALL_TIME_SALES_QUERY)).rejects.toThrow(/გვერდების ლიმიტი/);
    expect(pageCalls()).toHaveLength(100);
    expect(h.dealMax).toBe(1);
  });
});
