import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { funnel } from "./metrics";
import { NOV_2026_ACCEPTANCE } from "./marketingBaseline";
import { buildWeeklySeries } from "./overviewWeekly";
import { cancelDeals, saleDeals } from "./reports";
import { createdSalesDeals, isSalesPipelineDeal } from "./salesPipeline";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** თბილისის შუადღე → createdMs. იგივე კალენდარული დღეა, რაც marketing RPC-ის Asia/Tbilisi თარიღი. */
const tb = (day: string) => Date.parse(`${day}T12:00:00+04:00`);

function created(id: number, category: number | null, day: string, grp = "lead") {
  return { id, category_id: category, createdMs: tb(day), grp, contract_date: null as string | null };
}

describe("გაყიდვების მილსადენი category_id = 0", () => {
  it("მარკეტინგის RPC-სავით მხოლოდ 0 ითვლის, NULL და 3/4 არა", () => {
    expect(isSalesPipelineDeal({ category_id: 0 })).toBe(true);
    expect(isSalesPipelineDeal({ category_id: 3 })).toBe(false);
    expect(isSalesPipelineDeal({ category_id: 4 })).toBe(false);
    expect(isSalesPipelineDeal({ category_id: null })).toBe(false);
    expect(isSalesPipelineDeal({})).toBe(false);
  });

  it("1–14 დეკემბერი: 830-დან 711 რჩება და მარკეტინგის ლიდის წესს ემთხვევა", () => {
    const inside = "2026-12-07";
    const leads = [
      ...Array.from({ length: 711 }, (_, i) => created(i + 1, 0, inside)),
      ...Array.from({ length: 119 }, (_, i) => created(10_000 + i, i % 2 === 0 ? 3 : 4, inside)),
      created(20_001, 0, "2026-11-30"),
      created(20_002, 0, "2026-12-15"),
      created(20_003, 3, "2026-12-01"),
      created(20_004, 4, "2026-12-14"),
    ];
    expect(leads.filter((deal) => deal.category_id === 0 || deal.category_id === 3 || deal.category_id === 4)).toHaveLength(834);
    const windowDeals = leads.filter((deal) => {
      const day = new Date(deal.createdMs + 4 * 3600_000).toISOString().slice(0, 10);
      return day >= "2026-12-01" && day <= "2026-12-14";
    });
    expect(windowDeals).toHaveLength(830 + 2);
    const selected = createdSalesDeals(leads, "2026-12-01", "2026-12-14", "");
    const marketingLeads = windowDeals.filter((deal) => deal.category_id === 0);
    expect(marketingLeads).toHaveLength(711);
    expect(selected.map((deal) => deal.id).sort((a, b) => a - b)).toEqual(marketingLeads.map((deal) => deal.id).sort((a, b) => a - b));
  });

  it("ფანელი, კვირის სვეტი და ახალი გარიგებები სხვა მილსადენს არ ამატებს", () => {
    const rows = [
      { ...created(1, 0, "2026-12-02"), contract_date: null },
      { ...created(2, 0, "2026-12-10", "booked"), contract_date: "2026-12-10" },
      { ...created(3, 3, "2026-12-05", "aftersale"), contract_date: "2026-12-05" },
      { ...created(4, 4, "2026-12-08", "other"), contract_date: null },
    ];
    const createdOnly = createdSalesDeals(rows, "2026-12-01", "2026-12-14", "");
    expect(createdOnly.map((deal) => deal.id)).toEqual([1, 2]);
    expect(funnel(createdOnly as never).leads).toBe(2);
    const sold = rows.filter((deal) => deal.category_id === 0 && deal.contract_date);
    const weekly = buildWeeklySeries(createdOnly, sold);
    expect(weekly.reduce((sum, point) => sum + point.created, 0)).toBe(2);
    expect(weekly.reduce((sum, point) => sum + point.sold, 0)).toBe(1);
    expect(buildWeeklySeries(rows, rows.filter((deal) => deal.contract_date)).reduce((sum, point) => sum + point.created, 0)).toBe(4);
  });

  it("ეტაპის ჯგუფი მილსადენის ფილტრის შემდეგ მოქმედებს", () => {
    const rows = [
      created(1, 0, "2026-12-02", "lead"),
      created(2, 0, "2026-12-03", "booked"),
      created(3, 3, "2026-12-04", "booked"),
    ];
    expect(createdSalesDeals(rows, "2026-12-01", "2026-12-14", "booked").map((deal) => deal.id)).toEqual([2]);
  });
});

describe("ნოემბერი 2026 და გაუქმება ამ ფილტრს არ ეხება", () => {
  const sale = {
    id: 1, category_id: 0, stage_id: "WON", stageName: "დასრულება", grp: "contracted", deal_type: "sale",
    contract_date: "2026-11-04", contract_cancel_date: null, amount: 1000, price: 1000, sq_m: 10, project: "HISNI",
  };
  const cancel = {
    id: 2, category_id: 0, stage_id: "30", stageName: "გაუქმება", grp: "cancel", deal_type: "cancel",
    contract_date: "2026-10-01", contract_cancel_date: "2026-11-04", amount: 100, price: 100, sq_m: 5, project: "HISNI",
  };
  const afterSale = {
    id: 30, category_id: 3, stage_id: "C3:WON", stageName: "დასრულება", grp: "aftersale", deal_type: "other",
    contract_date: "2026-11-20", contract_cancel_date: "2026-11-20", amount: 50000, price: 50000, sq_m: 30, project: "HISNI",
  };
  const pipeline4 = {
    id: 40, category_id: 4, stage_id: "30", stageName: "გაუქმება", grp: "cancel", deal_type: "cancel",
    contract_date: "2026-10-01", contract_cancel_date: "2026-11-04", amount: 90000, price: 90000, sq_m: 80, project: "HISNI",
  };

  it("ხელშეკრულება და გაუქმება ძველ წესზე რჩება: მილსადენი 0, 3 და 4 არ ემატება", () => {
    const base = [sale, cancel, afterSale, pipeline4];
    expect(saleDeals(base, "2026-11-01", "2026-11-30").map((deal) => deal.id)).toEqual([1]);
    expect(cancelDeals(base, "2026-11-01", "2026-11-30").map((deal) => deal.id)).toEqual([2]);
    expect(createdSalesDeals(
      base.map((deal) => ({ ...deal, createdMs: tb("2026-11-04") })),
      "2026-11-01",
      "2026-11-30",
      "",
    ).map((deal) => deal.id)).toEqual([1, 2]);
  });

  it("ბაზისის რიცხვები მარკეტინგის RPC-შია და გაყიდვების გვერდის ფილტრი მათ არ ცვლის", () => {
    expect(NOV_2026_ACCEPTANCE.created).toBe(2290);
    expect(NOV_2026_ACCEPTANCE.booked).toBe(420);
    expect(NOV_2026_ACCEPTANCE.soldCohort).toBe(258);
    expect(NOV_2026_ACCEPTANCE.soldContract).toBe(324);
    const phase2 = read("../../supabase/migrations/20261214090000_marketing_phase2a_taxonomy_flags.sql");
    expect(phase2).toContain("where d.category_id = 0");
    expect(phase2).toContain("created 2290 / booked 420 / sold cohort 258 / sold contract 324");
    const aggregate = read("./marketingAggregate.ts");
    expect(aggregate).toContain('if (dealStatus(deal) === "sold" && deal.price) out.revenue += deal.price');
    expect(aggregate).not.toContain("createdSalesDeals");
    const marketingPage = read("../pages/marketing/MarketingAnalytics.tsx");
    // ხელშეკრულების თარიღით: იგივე წესი, რაც გაყიდვებში (4 ეტაპი ან შემდეგ გაუქმებული)
    expect(marketingPage).toContain("contractRevenue(contract)");
    expect(marketingPage).toContain("contractSoldCount(contract)");
    expect(marketingPage).not.toContain("createdSalesDeals");
    const salesPage = read("../pages/sales/SalesPage.tsx");
    expect(salesPage).toContain("createdSalesDeals(base, from, to, grp)");
    expect(salesPage).toContain("isCancelDeal(d)");
    expect(salesPage).not.toContain("createdSalesDeals(cancels");
    const reports = read("../pages/sales/LivingReports.tsx");
    expect(reports).toContain("cancelDeals(base, from, to)");
    // ხელშეკრულებების რეპორტი = იგივე გაყიდვები, რაც მიმოხილვაში (7-ის დახურვა, გაუქმება არ აკლებს)
    expect(reports).toContain("filterSalesStage(periodSales, mode)");
    expect(reports).toContain("isContractSale(deal)");
    expect(reports).not.toContain("createdSalesDeals");
    const overview = read("../pages/sales/Overview.tsx");
    const funnelView = read("../pages/sales/FunnelView.tsx");
    const timing = read("../pages/sales/Timing.tsx");
    const table = read("../pages/sales/DealsTable.tsx");
    expect(overview).toContain("buildWeeklySeries(deals, sales)");
    expect(overview).toContain("funnel(deals)");
    expect(funnelView).toContain("funnel(deals)");
    expect(timing).toContain("stageStats(deals");
    expect(table).toContain('mode === "sales" ? sales : created');
  });
});
