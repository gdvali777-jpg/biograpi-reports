// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sortRows, type SortState } from "../../components/ui";
import { fmtNum, fmtPct } from "../../lib/format";
import { buildCitizenship, buildCountry, dealStatus } from "../../lib/marketingAggregate";
import { NOV_2026_ACCEPTANCE } from "../../lib/marketingBaseline";
import type { NormSummary } from "../../lib/marketingCitizenship";
import {
  dealHasAdId,
  emptyMarketingDeal,
  normalizeMarketingDeal,
  type MarketingDateMode,
  type MarketingDeal,
} from "../../lib/marketingDeals";
import { demoMarketingDeals } from "../../lib/marketingDemo";
import {
  adaptDemoBlock,
  adaptMarketingDemographics,
  demographicsFromDeals,
  parseMarketingDemographics,
} from "../../lib/marketingDemographics";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Actor = {
  email: string;
  role: string;
  active: boolean;
  modules: string[];
  reports: string[];
  project_scope: string[];
  can_export: boolean;
  can_view_pii: boolean;
};

const viewer: Actor = {
  email: "analyst@biograpi.ge",
  role: "viewer",
  active: true,
  modules: ["marketing"],
  reports: ["marketing_analytics"],
  project_scope: [],
  can_export: false,
  can_view_pii: false,
};

const h = vi.hoisted(() => ({
  profile: {
    email: "analyst@biograpi.ge",
    role: "viewer",
    active: true,
    modules: ["marketing"],
    reports: ["marketing_analytics"],
    project_scope: [] as string[],
    can_export: false,
    can_view_pii: false,
  },
  gate: false,
  deals: vi.fn(),
  demographics: vi.fn(),
}));

vi.mock("../../auth", () => ({ useAuth: () => ({ profile: h.profile }) }));
vi.mock("recharts", () => {
  const Pass = ({ children }: { children?: unknown }) => children ?? null;
  return {
    ResponsiveContainer: Pass,
    BarChart: Pass,
    Bar: () => null,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: () => null,
    Legend: () => null,
    Cell: () => null,
    LabelList: () => null,
  };
});
vi.mock("../../lib/api", () => ({
  api: {
    marketingDeals: (...args: unknown[]) => h.deals(...args),
    marketingDemographics: (...args: unknown[]) => h.demographics(...args),
    marketingEverActive: async () => null,
    digitalStageNames: async () => ({}),
  },
}));

import { MarketingAnalytics } from "./MarketingAnalytics";

const GCLID_MARK = "exampleGclidValueThatIsVeryLong";
const LEAD_MARK = "l:120210987654321";
const NOV = { from: "2026-11-01", to: "2026-11-30" };

function gateRows(rows: readonly MarketingDeal[]): MarketingDeal[] {
  return rows.map((row) => ({
    ...row,
    meta_lead_id: null,
    gclid: null,
    gbraid: null,
    demo_country: null,
    demo_citizenship: null,
    demo_gender: null,
    demo_employment: null,
    has_ad_id: dealHasAdId(row),
  }));
}

function fourBlocks(rows: readonly MarketingDeal[]) {
  const sold = rows.filter((deal) => dealStatus(deal) === "sold");
  return {
    citizenship: buildCitizenship(rows),
    country: buildCountry(rows),
    citizenship_sold: buildCitizenship(sold),
    country_sold: buildCountry(sold),
  };
}

function adaptedBlocks(rows: readonly MarketingDeal[], mode: MarketingDateMode) {
  const view = adaptMarketingDemographics(demographicsFromDeals(rows, { ...NOV, date_mode: mode }));
  return {
    citizenship: view.citizenship,
    country: view.country,
    citizenship_sold: view.citizenshipSold,
    country_sold: view.countrySold,
  };
}

function chartBars(summary: NormSummary): string[] {
  return summary.rows
    .filter((row) => row.kind !== "unknown")
    .slice(0, 8)
    .map((row) => `${row.label} ლიდი ${fmtNum(row.count)}, გაყიდული (კოჰორტა) ${fmtNum(row.sold)}`);
}

function expectedDemography(rows: readonly MarketingDeal[]) {
  const citizenship = buildCitizenship(rows);
  const country = buildCountry(rows);
  const sold = rows.filter((deal) => dealStatus(deal) === "sold");
  const citizenSold = buildCitizenship(sold);
  const countrySold = buildCountry(sold);
  const sort: SortState = { key: "count", dir: -1 };
  return {
    kpis: [
      { label: "მოქალაქეობის შევსება", value: fmtPct(citizenship.fillRate), foot: `${fmtNum(citizenship.filled)} / ${fmtNum(citizenship.total)} · შექმნის კოჰორტა` },
      { label: "მოქალაქეობის შევსება, გაყიდული", value: fmtPct(citizenSold.fillRate), foot: `ივსება ხელშეკრულებისას · ${fmtNum(citizenSold.filled)} / ${fmtNum(citizenSold.total)}` },
      { label: "დაუმეპავი მოქალაქეობა", value: fmtNum(citizenship.unmatched), foot: "«სხვა» — ცნობარში გადასატანი" },
      { label: "ქვეყნის შევსება", value: fmtPct(country.fillRate), foot: "Bitrix-ის enum ID" },
      { label: "ქვეყნის შევსება, გაყიდული", value: fmtPct(countrySold.fillRate), foot: `ივსება ხელშეკრულებისას · ${fmtNum(countrySold.filled)} / ${fmtNum(countrySold.total)}` },
      { label: "დაუმეპავი ქვეყანა", value: fmtNum(country.unmatched), foot: "უცნობი enum ID" },
    ],
    charts: [
      { title: "მოქალაქეობა", bars: chartBars(citizenship) },
      { title: "ქვეყანა", bars: chartBars(country) },
    ],
    table: sortRows(citizenship.rows, sort, (row, key) => row[key as keyof typeof row]).map((row) => [
      row.label, fmtNum(row.count), fmtNum(row.sold), fmtPct(row.cvr),
    ]),
  };
}

function demographyView() {
  const kpis = [...document.querySelectorAll(".mkt-kpi")].map((el) => ({
    label: el.querySelector(".label")?.textContent ?? "",
    value: el.querySelector(".value")?.textContent ?? "",
    foot: el.querySelector(".foot")?.textContent ?? "",
  }));
  const charts = [...document.querySelectorAll(".mkt-split section")].map((section) => ({
    title: section.querySelector("h3")?.textContent ?? "",
    bars: [...section.querySelectorAll(".mkt-values li")].map((li) => (li.textContent ?? "").replace(/\s+/g, " ").trim()),
  }));
  const table = [...document.querySelectorAll(".mkt-table tbody tr")].map((tr) =>
    [...tr.querySelectorAll("td")].map((td) => (td.textContent ?? "").trim()),
  );
  return { kpis, charts, table };
}

function idRows(): string[] {
  return [...document.querySelectorAll("table.mkt-ids tbody td.num")].map((td) => td.textContent ?? "");
}

function copyCount(label: string): number {
  return document.querySelectorAll(`button[aria-label="კოპირება, ${label}"]`).length;
}

let root: Root | null = null;

function installBrowserStubs() {
  if (!window.matchMedia) {
    window.matchMedia = (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    });
  }
  if (!("ResizeObserver" in window)) {
    class Observer {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Object.defineProperty(window, "ResizeObserver", { configurable: true, writable: true, value: Observer });
  }
}

async function click(el: Element | null | undefined) {
  if (!el) throw new Error("ელემენტი არ მოიძებნა");
  await act(async () => { (el as HTMLElement).click(); });
}

async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    if (!document.body.textContent?.includes("იტვირთება")) return;
  }
  throw new Error(`ჩატვირთვა არ დასრულდა: ${document.body.textContent?.slice(0, 240)}`);
}

async function mount() {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(MarketingAnalytics)); });
  await settle();
}

async function selectMonth(value: string) {
  await click(document.querySelector('button[aria-label="თვე"]'));
  const option = document.querySelector(`button[data-month="${value}"]`);
  if (!option) throw new Error(`თვე არ არის სიაში: ${value}`);
  await click(option);
  await settle();
}

async function openTab(label: string) {
  const tab = [...document.querySelectorAll('[role="tab"]')].find((button) => button.textContent?.includes(label));
  await click(tab);
  await settle();
}

beforeEach(() => {
  installBrowserStubs();
  h.profile = { ...viewer };
  h.gate = false;
  h.deals.mockReset();
  h.demographics.mockReset();
  h.deals.mockImplementation(async (from: string, to: string, mode: MarketingDateMode) => {
    const rows = demoMarketingDeals(from, to, mode);
    return h.gate ? gateRows(rows) : rows;
  });
  h.demographics.mockImplementation(async (from: string, to: string, mode: MarketingDateMode) => (
    demographicsFromDeals(demoMarketingDeals(from, to, mode), { from, to, date_mode: mode })
  ));
});

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
});

describe("dealHasAdId", () => {
  it("has_ad_id თუ არის, ის წყვეტს; ძველ RPC-ზე ექვსი გასაღები რჩება", () => {
    expect(dealHasAdId(emptyMarketingDeal(1, { has_ad_id: true }))).toBe(true);
    expect(dealHasAdId(emptyMarketingDeal(2, { has_ad_id: false, meta_lead_id: "demo-lead" }))).toBe(false);
    expect(emptyMarketingDeal(3, { meta_lead_id: "demo-lead" }).has_ad_id).toBeUndefined();
    expect(dealHasAdId(emptyMarketingDeal(3, { meta_lead_id: "demo-lead" }))).toBe(true);
    expect(dealHasAdId(emptyMarketingDeal(4, { gclid: "  " }))).toBe(false);
    expect(dealHasAdId(emptyMarketingDeal(5, { has_ad_id: true, gclid: "  " }))).toBe(true);
    const leadOnly = emptyMarketingDeal(6, { has_ad_id: true, meta_lead_id: null, gclid: null, gbraid: null });
    expect(dealHasAdId(leadOnly)).toBe(true);
    expect(dealHasAdId({ ...leadOnly, has_ad_id: undefined })).toBe(false);
  });

  it("ნორმალიზაცია ძველ პასუხზე has_ad_id-ს undefined-ად ტოვებს", () => {
    expect(normalizeMarketingDeal({ deal_id: 1, meta_lead_id: "demo-lead" }).has_ad_id).toBeUndefined();
    expect(normalizeMarketingDeal({ deal_id: 2, has_ad_id: null }).has_ad_id).toBeUndefined();
    expect(normalizeMarketingDeal({ deal_id: 3, has_ad_id: false, gclid: "demo-gclid" }).has_ad_id).toBe(false);
    expect(normalizeMarketingDeal({ deal_id: 4, has_ad_id: true }).has_ad_id).toBe(true);
    expect(dealHasAdId(normalizeMarketingDeal({ deal_id: 4, has_ad_id: true }))).toBe(true);
    expect(dealHasAdId(normalizeMarketingDeal({ deal_id: 3, has_ad_id: false, meta_campaign_id: "demo-campaign" }))).toBe(false);
  });

  it("PII-ს გარეშე დანულებული იდები სტრიქონს არ კარგავს", () => {
    const full = demoMarketingDeals("2026-12-01", "2026-12-31", "created");
    const gated = gateRows(full);
    const leadOnly = gated.find((deal) => deal.deal_id === 18);
    expect(full.filter(dealHasAdId)).not.toHaveLength(0);
    expect(gated.filter(dealHasAdId)).toHaveLength(full.filter(dealHasAdId).length);
    expect(leadOnly && dealHasAdId(leadOnly)).toBe(true);
    expect(leadOnly && dealHasAdId({ ...leadOnly, has_ad_id: undefined })).toBe(false);
    expect(gated.every((deal) => deal.meta_lead_id == null && deal.gclid == null && deal.gbraid == null)).toBe(true);
    expect(gated.find((deal) => deal.deal_id === 1)?.meta_campaign_id).toBeTruthy();
  });
});

describe("ნოემბრის დემო აგრეგატი", () => {
  it("ნოემბრის acceptance ტოტალები უცვლელია", () => {
    expect(NOV_2026_ACCEPTANCE.created).toBe(2290);
    expect(NOV_2026_ACCEPTANCE.booked).toBe(420);
    expect(NOV_2026_ACCEPTANCE.soldCohort).toBe(258);
    expect(NOV_2026_ACCEPTANCE.soldContract).toBe(324);
  });

  it("ოთხივე ბლოკი ძველ buildCitizenship/buildCountry-ს ემთხვევა, created და contract", () => {
    const created = demoMarketingDeals(NOV.from, NOV.to, "created");
    const contract = demoMarketingDeals(NOV.from, NOV.to, "contract");
    expect(created.length).toBeGreaterThan(0);
    expect(contract.length).toBeGreaterThan(0);
    expect(created.some((deal) => deal.demo_citizenship === "საქართველო")).toBe(true);
    expect(contract.some((deal) => deal.demo_citizenship === "Italy")).toBe(true);
    expect(adaptedBlocks(created, "created")).toEqual(fourBlocks(created));
    expect(adaptedBlocks(contract, "contract")).toEqual(fourBlocks(contract));
    const parsed = parseMarketingDemographics(JSON.parse(JSON.stringify(
      demographicsFromDeals(created, { ...NOV, date_mode: "created" }),
    )));
    expect(adaptMarketingDemographics(parsed).citizenship).toEqual(buildCitizenship(created));
    expect(adaptMarketingDemographics(parsed).countrySold).toEqual(buildCountry(created.filter((deal) => dealStatus(deal) === "sold")));
    const nulled = created.map((deal) => ({ ...deal, demo_citizenship: null, demo_country: null, demo_gender: null, demo_employment: null }));
    expect(buildCitizenship(nulled)).not.toEqual(buildCitizenship(created));
    expect(adaptDemoBlock({ total: 0, filled: 0, mapped: 0, unknown: 0, unmatched: 0, rows: [] }).fillRate).toBeNull();
  });
});

describe("იდენტიფიკატორების ცხრილი PII-ს გარეშე", () => {
  async function openIds() {
    await mount();
    await selectMonth("2026-12");
    await openTab("არხები");
  }

  it("სტრიქონები რჩება, გეითებული უჯრები „დამალულია“ და კოპირება არ აქვს", async () => {
    h.gate = false;
    h.profile = { ...viewer, can_view_pii: true };
    await openIds();
    const withPii = idRows();
    expect(withPii).toContain("18");
    expect(document.body.textContent).toContain(GCLID_MARK);
    expect(document.body.textContent).toContain(LEAD_MARK);
    expect(copyCount("Google კლიკის ID (gclid)")).toBeGreaterThan(0);
    expect(document.querySelectorAll("table.mkt-ids .mkt-hidden")).toHaveLength(0);
    act(() => { root?.unmount(); });
    root = null;

    h.gate = true;
    h.profile = { ...viewer, can_view_pii: false };
    await openIds();
    expect(idRows()).toEqual(withPii);
    expect(document.body.textContent).not.toContain(GCLID_MARK);
    expect(document.body.textContent).not.toContain(LEAD_MARK);
    const hidden = [...document.querySelectorAll("table.mkt-ids .mkt-hidden")];
    expect(hidden.length).toBe(withPii.length * 3);
    expect(hidden.every((el) => el.textContent === "დამალულია")).toBe(true);
    expect(hidden.every((el) => !el.closest("td")?.querySelector("button"))).toBe(true);
    expect(copyCount("Meta ლიდის ID")).toBe(0);
    expect(copyCount("Google კლიკის ID (gclid)")).toBe(0);
    expect(copyCount("Google gbraid")).toBe(0);
    expect(copyCount("Meta კამპანიის ID")).toBeGreaterThan(0);
    expect(document.body.textContent).toContain("120210555666777888999000111222333444");
  });

  it("მნიშვნელობა რომ დარჩეს, მაყურებელი მაინც ვერ კოპირებს", async () => {
    h.gate = false;
    h.profile = { ...viewer };
    await openIds();
    expect(document.body.textContent).not.toContain(GCLID_MARK);
    expect(copyCount("Google კლიკის ID (gclid)")).toBe(0);
    expect(document.querySelectorAll("table.mkt-ids .mkt-hidden").length).toBeGreaterThan(0);
  });

  it("ადმინი და g.dvali PII-ს ხედავენ მაშინაც, როცა დროშა გამორთულია", async () => {
    h.gate = false;
    h.profile = { ...viewer, email: "admin@biograpi.ge", role: "admin", can_view_pii: false, modules: [], reports: [] };
    await openIds();
    expect(document.body.textContent).toContain(GCLID_MARK);
    expect(copyCount("Google კლიკის ID (gclid)")).toBeGreaterThan(0);
    act(() => { root?.unmount(); });
    root = null;

    h.profile = { ...viewer, email: "g.dvali@biograpi.ge", role: "viewer", active: false, can_view_pii: false, modules: [], reports: [] };
    await openIds();
    expect(document.body.textContent).toContain(LEAD_MARK);
    expect(document.querySelectorAll("table.mkt-ids .mkt-hidden")).toHaveLength(0);
  });
});

describe("დემოგრაფიის ჩანართი", () => {
  it("აგრეგატი და ძველი გამოთვლა ერთნაირად ჩანს, PII-ს გარეშეც", async () => {
    const created = demoMarketingDeals(NOV.from, NOV.to, "created");
    const expected = expectedDemography(created);
    expect(expected.charts[0]?.bars.length).toBeGreaterThan(0);
    expect(expected.charts[0]?.bars.length).toBeLessThanOrEqual(8);
    expect(expected.charts[1]?.bars.length).toBeGreaterThan(0);
    expect(expected.charts.every((chart) => chart.bars.every((bar) => !bar.startsWith("უცნობი")))).toBe(true);
    expect(expected.table.some((row) => row[0] === "უცნობი")).toBe(true);

    h.gate = true;
    h.profile = { ...viewer, can_view_pii: false };
    await mount();
    await selectMonth("2026-11");
    await openTab("დემოგრაფია");
    expect(h.demographics).toHaveBeenCalledWith(NOV.from, NOV.to, "created");
    const hiddenViewer = demographyView();
    expect(hiddenViewer).toEqual(expected);
    expect(document.body.textContent).not.toContain("ფანელი");
    act(() => { root?.unmount(); });
    root = null;

    h.gate = false;
    h.profile = { ...viewer, can_view_pii: true };
    await mount();
    await selectMonth("2026-11");
    await openTab("დემოგრაფია");
    expect(demographyView()).toEqual(hiddenViewer);
  });
});
