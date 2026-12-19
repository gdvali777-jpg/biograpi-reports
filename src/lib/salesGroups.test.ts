import { describe, expect, it } from "vitest";
import { salesGroupView } from "./salesGroups";

const ALL: [string, string][] = [
  ["overview", "მიმოხილვა"], ["funnel", "Sales Funnel"], ["timing", "ლიდის / ციკლის დრო"], ["deals", "გარიგებები"],
  ["report", "გაყიდვების რეპორტი"], ["cancellations", "გაუქმებები"], ["changes", "ბინის ცვლილება"],
  ["booking", "ჯავშანი / SLA"], ["contact_deals", "კონტაქტის გარიგებები"], ["cold_leads", "Cold Leads"],
];

describe("salesGroupView", () => {
  it("puts the 10 tabs into 4 groups and shows the current group's tabs", () => {
    const v = salesGroupView(ALL, "cancellations");
    expect(v.groups.map((g) => g.key)).toEqual(["overview", "deals", "booking", "leads"]);
    expect(v.groups.map((g) => g.first)).toEqual(["overview", "deals", "booking", "cold_leads"]);
    expect(v.current).toBe("deals");
    expect(v.sub.map(([k]) => k)).toEqual(["deals", "report", "cancellations", "changes", "contact_deals"]);
  });

  it("a one-tab group has no second row", () => {
    expect(salesGroupView(ALL, "booking").sub).toEqual([]);
    expect(salesGroupView(ALL, "cold_leads").sub).toEqual([]);
  });

  it("hides groups whose tabs the user cannot see and starts a group at its first visible tab", () => {
    const v = salesGroupView(ALL.filter(([k]) => k !== "overview" && k !== "cold_leads"), "funnel");
    expect(v.groups.map((g) => g.key)).toEqual(["overview", "deals", "booking"]);
    expect(v.groups[0].first).toBe("funnel");
    expect(v.sub.map(([k]) => k)).toEqual(["funnel", "timing"]);
  });

  it("a many-tab group still names its only visible report", () => {
    const v = salesGroupView(ALL.filter(([k]) => k === "contact_deals"), "contact_deals");
    expect(v.groups.map((g) => g.label)).toEqual(["გარიგებები"]);
    expect(v.sub).toEqual([["contact_deals", "კონტაქტის გარიგებები"]]);
  });

  it("keeps every visible tab reachable", () => {
    const v = salesGroupView(ALL, "overview");
    const reachable = new Set<string>();
    for (const g of v.groups) salesGroupView(ALL, g.first).sub.forEach(([k]) => reachable.add(k));
    v.groups.forEach((g) => reachable.add(g.first));
    expect([...reachable].sort()).toEqual(ALL.map(([k]) => k).sort());
  });
});
