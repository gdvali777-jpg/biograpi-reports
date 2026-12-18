import { describe, expect, it } from "vitest";
import { buildCampaigns, contractRevenue, contractSoldCount, contractSoldSplit, NO_CAMPAIGN } from "./marketingAggregate";
import { emptyMarketingDeal } from "./marketingDeals";

const d = emptyMarketingDeal;

describe("კამპანიის ძაბრი", () => {
  const created = [
    d(1, { attr_campaign_name: "Hisni Dec", attr_platform: "meta", meta_adset_name: "Lookalike", meta_ad_name: "Video A", is_booked: true, is_sold: true, price: 100000 }),
    d(2, { attr_campaign_name: "Hisni Dec", attr_platform: "meta", meta_adset_name: "Lookalike", meta_ad_name: "Video B", is_booked: true }),
    d(3, { attr_campaign_name: "Hisni Dec", attr_platform: "meta", meta_adset_name: "Broad", meta_ad_name: "Video A", is_lost: true }),
    d(4, { utm_campaign: "google-brand", attr_platform: "google", is_trash: true }),
    d(5, { source_id: "CALL" }),
  ];
  const contract = [d(1, { attr_campaign_name: "Hisni Dec", attr_platform: "meta", is_sold: true }), d(9, { is_sold: true })];

  it("კამპანიის დონე: ძაბრი და კონვერსიები; კამპანიის გარეშე — ბოლოს", () => {
    const rows = buildCampaigns(created, contract);
    expect(rows.map((r) => r.name)).toEqual(["Hisni Dec", "google-brand", NO_CAMPAIGN]);
    const hisni = rows[0];
    expect([hisni.leads, hisni.booked, hisni.cohortSold, hisni.contractSold, hisni.revenue]).toEqual([3, 2, 1, 1, 100000]);
    expect(hisni.leadToBooked).toBeCloseTo(2 / 3);
    expect(hisni.bookedToSold).toBeCloseTo(0.5);
    expect(hisni.leadToSold).toBeCloseTo(1 / 3);
    expect(hisni.lostShare).toBeCloseTo(1 / 3);
    expect(rows[1].lostShare).toBe(1);
    expect(rows[2].none).toBe(true);
    expect(rows[2].contractSold).toBe(1);
    expect(rows.reduce((n, r) => n + r.leads, 0)).toBe(created.length);
  });

  it("ადსეტის და რეკლამის დონე", () => {
    expect(buildCampaigns(created, [], "adset").filter((r) => !r.none).map((r) => `${r.campaign}/${r.name}:${r.leads}`).sort()).toEqual(["Hisni Dec/Broad:1", "Hisni Dec/Lookalike:2", "google-brand/(ადსეტი უცნობია):1"].sort());
    expect(buildCampaigns(created, [], "ad").filter((r) => r.campaign === "Hisni Dec")).toHaveLength(3);
  });

  it("„აქტიური“: უცნობია — null; ცნობილია — ითვლება და ლიდი→აქტიური", () => {
    expect(buildCampaigns(created, contract)[0].active).toBeNull();
    const withActive = created.map((deal) => ({ ...deal, is_active: deal.deal_id <= 3 }));
    const hisni = buildCampaigns(withActive, contract)[0];
    expect(hisni.active).toBe(3);
    expect(hisni.leadToActive).toBe(1);
  });

  it("ხელშეკრულებით გაყიდული: ამ პერიოდის ლიდებიდან და ძველიდან", () => {
    const rows = [
      d(1, { is_sold: true, date_create_tbilisi: "2026-12-03" }),
      d(2, { is_sold: true, date_create_tbilisi: "2026-10-20" }),
      d(3, { is_sold: true, date_create_tbilisi: null }),
      d(4, { is_lost: true, date_create_tbilisi: "2026-12-05" }),
    ];
    expect(contractSoldSplit(rows, "2026-12-01", "2026-12-31")).toEqual({ fresh: 1, older: 2 });
  });

  it("ხელშეკრულებით გაყიდული: გაუქმებული ითვლება, ბინის ცვლილება — არა", () => {
    const rows = [
      d(1, { is_sold: true, price: 100 }),
      d(2, { stage_id: "30", is_cancelled: true, price: 50 }),
      d(3, { stage_id: "31", is_cancelled: true, price: 70 }),
      d(4, { is_lost: true }),
    ];
    expect(contractSoldCount(rows)).toBe(2);
    expect(contractRevenue(rows)).toBe(150);
  });
});
