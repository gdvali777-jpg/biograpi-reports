import { describe, expect, it } from "vitest";
import {
  ACTIVE_CONTRACT_STAGES,
  DEFAULT_SYNC_PIPELINES,
  accessCacheStamp,
  bitrixDealListFilter,
  dedupeBy,
  mergePendingIds,
  defaultGrants,
  syncPersistNeedsReset,
  classifyDealType,
  classifyStageGroup,
  displayPersonName,
  displayPersonalId,
  effectiveAccess,
  excelPrice,
  filterSalesStage,
  isCancelDeal,
  isChangeDeal,
  isSaleDeal,
  maskPersonName,
  maskPersonalId,
  normalizeChangedDealId,
  parseBitrixNumber,
  productTypeLabel,
  projectAllowed,
  canManageUsers,
  canSeeReport,
} from "./domain";
import { csvEscape, toCsv } from "./format";
import { monthlyCancellationStats, projectStats, saleDeals } from "./reports";
import type { ReportDeal } from "./reports";
import { demoSalesData } from "./demo";

describe("bitrix-sync — მილსადენები და ეტაპები", () => {
  it("ნაგულისხმევი სინქრონიზაცია იღებს გაყიდვებს, After Sale-ს და გაუქმებულ ხელშეკრულებებს", () => {
    expect([...DEFAULT_SYNC_PIPELINES]).toEqual([0, 3, 4]);
  });

  it("გაუქმება და ცვლილება Pipeline 0-ის ეტაპებია 30 და 31, After Sale კი გაყიდვა არ არის", () => {
    expect(classifyStageGroup("30", "გაუქმება", "F", 0)).toBe("cancel");
    expect(classifyStageGroup("31", "ბინის ცვლილება", "P", 0)).toBe("change");
    expect(classifyDealType({ stageId: "30", categoryId: 0 })).toBe("cancel");
    expect(classifyDealType({ stageId: "31", categoryId: 0 })).toBe("change");
    expect(classifyStageGroup("C3:LOSE", "გაუქმება", "F", 3)).toBe("aftersale");
    expect(classifyStageGroup("C3:2", "ბინის ცვლილება", "P", 3)).toBe("aftersale");
    expect(classifyStageGroup("C3:WON", "დასრულება", "S", 3)).toBe("aftersale");
    expect(classifyDealType({ stageId: "C3:WON", stageName: "დასრულება", categoryId: 3 })).toBe("other");
    expect(isSaleDeal({ stage_id: "C3:WON", stageName: "დასრულება", grp: "aftersale", category_id: 3, deal_type: "sale" })).toBe(false);
    expect(classifyStageGroup("C4:NEW", "ახალი", "P", 4)).toBe("other");
    expect(classifyStageGroup("LOSE", "ფასი", "F", 0)).toBe("lost");
  });

  it("ოთხი აქტიური ხელშეკრულების ეტაპი გაყიდვაა", () => {
    for (const name of ACTIVE_CONTRACT_STAGES) {
      expect(classifyStageGroup("UC_X", name, "P", 0)).toBe("contracted");
      expect(classifyDealType({ stageName: name, categoryId: 0 })).toBe("sale");
    }
    expect(classifyStageGroup("51", "მომლოდინეთა სია", "F", 0)).toBe("waitlist");
  });

  it("ორმხრივი ბმული გაყიდვას არ შლის, ეტაპი 31 კი ცვლილებაა", () => {
    expect(normalizeChangedDealId("93774,")).toBe("93774");
    expect(normalizeChangedDealId("")).toBeNull();
    const linkedSale = {
      stage_id: "WON", stageName: "დასრულება", grp: "contracted" as const, category_id: 0,
      deal_type: "sale" as const, changed_deal_id: "62055,",
    };
    const swap = { stage_id: "31", stageName: "ბინის ცვლილება", grp: "change" as const, category_id: 0, deal_type: "change" as const, changed_deal_id: "93774," };
    expect(isSaleDeal(linkedSale)).toBe(true);
    expect(isChangeDeal(linkedSale)).toBe(false);
    expect(isChangeDeal(swap)).toBe(true);
    expect(isSaleDeal(swap)).toBe(false);
    expect(isCancelDeal({ stage_id: "30", grp: "cancel", category_id: 0, deal_type: "cancel" })).toBe(true);
    expect(isCancelDeal({ stage_id: "C3:LOSE", grp: "aftersale", category_id: 3, deal_type: "cancel" })).toBe(false);
  });

  it("სინქი ეტაპ 30/31-ს შექმნის თარიღით არ ჭრის, ინკრემენტი კი DATE_MODIFY-ით მიდის", () => {
    expect(bitrixDealListFilter({ cursorId: 0, categories: [0], sinceIso: "2026-01-01T00:00:00+04:00", stageIds: ["30", "31"] })).toEqual({
      ">ID": 0, CATEGORY_ID: [0], STAGE_ID: ["30", "31"],
    });
    const full = bitrixDealListFilter({ cursorId: 0, categories: [0, 3, 4], sinceIso: "2026-01-01T00:00:00+04:00" });
    expect(full[">=DATE_CREATE"]).toBeUndefined();
    expect(full[">=DATE_MODIFY"]).toBe("2026-01-01T00:00:00+04:00");
    const incremental = bitrixDealListFilter({ cursorId: 10, categories: [0, 3, 4], sinceIso: "2026-01-01T00:00:00+04:00", modifyFrom: "2026-11-01T00:00:00+04:00" });
    expect(incremental[">=DATE_CREATE"]).toBeUndefined();
    expect(incremental[">=DATE_MODIFY"]).toBe("2026-11-01T00:00:00+04:00");
    expect(syncPersistNeedsReset({ since: "2026-01-01", categories: [0] }, "2026-01-01", [0, 3, 4])).toBe(true);
    expect(syncPersistNeedsReset({ since: "2026-01-01", categories: [4, 0, 3] }, "2026-01-01", [0, 3, 4])).toBe(false);
    expect(syncPersistNeedsReset({ since: "2025-01-01", categories: [0, 3, 4] }, "2026-01-01", [0, 3, 4])).toBe(true);
    expect(parseBitrixNumber("19,765.90")).toBe(19765.9);
    expect(excelPrice({ amount: 201917.2, price: 1, total_price: 9 })).toBe(201917.2);
    expect(productTypeLabel("420")).toBe("ბინა");
    expect(productTypeLabel("612")).toBe("პენტჰაუსი");
  });
});

function row(partial: Partial<ReportDeal> & Pick<ReportDeal, "id" | "project">): ReportDeal {
  return {
    stageName: "დასრულება",
    grp: "contracted",
    stage_id: "WON",
    category_id: 0,
    deal_type: "sale",
    contract_date: "2026-11-01",
    contract_cancel_date: null,
    changed_deal_id: null,
    change_type: null,
    price: 0,
    sq_m: 0,
    ...partial,
  };
}

describe("თვის გაუქმება და ბინის ცვლილება", () => {
  const deals: ReportDeal[] = [
    row({ id: 1, project: "HISNI", contract_date: "2026-11-02", price: 1000, sq_m: 10 }),
    row({ id: 2, project: "HISNI", contract_date: "2026-11-15", price: 2000, sq_m: 20, stageName: "გადამოწმებული/პირველი ტრანში", stage_id: "UC_41XZPE" }),
    row({ id: 3, project: "GARDANI", contract_date: "2026-11-20", price: 3000, sq_m: 30, stageName: "გადასამოწმებელი ხელშეკრულება" }),
    row({ id: 4, project: "HISNI", contract_date: "2026-11-27", change_date: "2026-11-27", price: 9999, sq_m: 99, changed_deal_id: "88001", deal_type: "change", grp: "change", stageName: "ბინის ცვლილება", stage_id: "31" }),
    row({ id: 8, project: "HISNI", contract_date: "2026-11-27", amount: 5000, price: 9999, changed_deal_id: "4", deal_type: "sale", grp: "contracted", stageName: "დასრულება", stage_id: "WON" }),
    row({ id: 5, project: "HISNI", contract_date: "2026-11-03", contract_cancel_date: "2026-11-03", amount: 100, price: 1, sq_m: 5, deal_type: "cancel", grp: "cancel", stageName: "გაუქმება", stage_id: "30" }),
    row({ id: 6, project: "SAKENI", contract_date: "2026-11-19", contract_cancel_date: "2026-11-19", amount: 50, sq_m: 2, deal_type: "cancel", grp: "cancel", stageName: "გაუქმება", stage_id: "30" }),
    row({ id: 9, project: "HISNI", contract_date: "2026-11-03", contract_cancel_date: "2026-11-03", amount: 100, sq_m: 5, deal_type: "cancel", grp: "aftersale", stageName: "გაუქმება", stage_id: "C3:LOSE", category_id: 3 }),
    row({ id: 7, project: "HISNI", contract_date: "2026-10-02", contract_cancel_date: "2026-10-02", price: 10, sq_m: 1, deal_type: "cancel", grp: "cancel", stageName: "გაუქმება", stage_id: "30" }),
  ];

  it("ნოემბრის მაჩვენებელი ითვლის მხოლოდ გაუქმებას და გაყიდვას, სვოპის გარეშე", () => {
    const [nov] = monthlyCancellationStats(deals, "2026-11-01", "2026-11-30");
    expect(nov.month).toBe("2026-11");
    expect(nov.salesCount).toBe(4);
    expect(nov.cancelCount).toBe(2);
    expect(nov.cancelValue).toBe(150);
    expect(nov.cancelSqm).toBe(7);
    expect(nov.rate).toBeCloseTo(2 / 4);
    expect(saleDeals(deals, "2026-11-01", "2026-11-30").map((deal) => deal.id)).toEqual([1, 2, 3, 8]);
  });

  it("ოქტომბრის გაუქმება ნოემბრის ჭრილში არ შედის, პროექტები კი ცალკე ჯამდება", () => {
    expect(monthlyCancellationStats(deals, "2026-11-01", "2026-11-30")).toHaveLength(1);
    const projects = projectStats(deals.filter((deal) => isCancelDeal(deal) && deal.contract_cancel_date?.startsWith("2026-11")));
    expect(projects.map((item) => item.project)).toEqual(["HISNI", "SAKENI"]);
    expect(projects[0]).toMatchObject({ count: 1, value: 100, sqm: 5 });
  });

  it("გაყიდვების რეპორტი არჩევს დასრულებას ან ოთხივე ეტაპს", () => {
    const sales = saleDeals(deals, "2026-11-01", "2026-11-30");
    expect(filterSalesStage(sales, "all").map((deal) => deal.id)).toEqual([1, 2, 3, 8]);
    expect(filterSalesStage(sales, "completion").map((deal) => deal.id)).toEqual([1, 8]);
  });
});

describe("სადემონსტრაციო მონაცემები", () => {
  it("ნოემბერ-დეკემბერში ჩანს გაუქმებაც და სვოპიც, სვოპი კი გაყიდვა არ არის", () => {
    const deals = demoSalesData().deals;
    const cancels = deals.filter((deal) => deal.deal_type === "cancel" && deal.contract_cancel_date?.startsWith("2026-12"));
    const changes = deals.filter((deal) => isChangeDeal(deal) && deal.contract_date?.startsWith("2026-12"));
    const linked = deals.find((deal) => deal.changed_deal_id === "88004");
    const duplicate = deals.find((deal) => deal.stage_id === "C3:LOSE");
    expect(cancels.length).toBeGreaterThan(0);
    expect(changes.length).toBeGreaterThan(0);
    expect(linked && isSaleDeal(linked)).toBe(true);
    expect(linked && isChangeDeal(linked)).toBe(false);
    expect(duplicate && isCancelDeal(duplicate)).toBe(false);
    expect(isSaleDeal(deals.find((deal) => deal.stage_id === "C3:WON")!)).toBe(false);
  });
});

describe("წვდომა და პერსონალური მონაცემები", () => {
  it("G.dvali@biograpi.ge რეგისტრის მიუხედავად სუპერ ადმინია", () => {
    const access = effectiveAccess({ email: "G.DVALI@biograpi.ge", role: "viewer", active: false, modules: [], reports: [], can_export: false, can_view_pii: false, project_scope: ["HISNI"] });
    expect(access?.role).toBe("super_admin");
    expect(access?.manageUsers).toBe(true);
    expect(access?.canExport).toBe(true);
    expect(access?.canViewPii).toBe(true);
    expect(access?.allProjects).toBe(true);
    expect(canSeeReport(access && { ...access, email: "g.dvali@biograpi.ge", role: "viewer", active: false }, "cancellations_report")).toBe(true);
    expect(canManageUsers({ email: "g.dvali@biograpi.ge", role: "viewer", active: false })).toBe(true);
    expect(projectAllowed({ email: "g.dvali@biograpi.ge", role: "viewer" }, "SAKENI")).toBe(true);
  });

  it("ძველი admin/user როლები ახალ იერარქიაში რჩება", () => {
    expect(effectiveAccess({ email: "admin@biograpi.ge", role: "admin", active: true })?.role).toBe("super_admin");
    const viewer = effectiveAccess({ email: "user@biograpi.ge", role: "user", active: true, modules: ["sales"], reports: ["overview"], can_export: false, can_view_pii: false, project_scope: [] });
    expect(viewer?.role).toBe("viewer");
    expect(viewer?.manageUsers).toBe(false);
    expect(canSeeReport({ email: "user@biograpi.ge", role: "user", active: true, modules: ["sales"], reports: ["overview"] }, "apartment_changes_report")).toBe(false);
  });

  it("დამკვირვებელს ექსპორტი და სხვისი პროექტი არ აქვს, სახელი და პირადი ნომერი იფარება", () => {
    const profile = { email: "viewer@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: ["sales_report"], can_export: false, can_view_pii: false, project_scope: ["SAKENI"] };
    expect(effectiveAccess(profile)?.canExport).toBe(false);
    expect(projectAllowed(profile, "SAKENI")).toBe(true);
    expect(projectAllowed(profile, "HISNI")).toBe(false);
    expect(displayPersonName(profile, "დემო კლიენტი")).toBe("დ. კ.");
    expect(displayPersonalId(profile, "00000000001")).toBe("•••••••0001");
    expect(maskPersonName("")).toBe("—");
    expect(maskPersonalId("1234")).toBe("••••");
    expect(displayPersonName({ ...profile, can_view_pii: true }, "დემო კლიენტი")).toBe("დემო კლიენტი");
  });

  it("აღმასრულებელს პერსონალური მონაცემის ტოგლი ემორჩილება და მომხმარებლებს არ მართავს", () => {
    const profile = { email: "executive@biograpi.ge", role: "executive", active: true, modules: ["sales", "finance"], reports: ["overview", "cancellations_report"], can_export: true, can_view_pii: false, project_scope: [] };
    const access = effectiveAccess(profile);
    expect(access?.manageUsers).toBe(false);
    expect(access?.canViewPii).toBe(false);
    expect(access?.allProjects).toBe(true);
    expect(canSeeReport(profile, "cancellations_report")).toBe(true);
    expect(canSeeReport(profile, "apartment_changes_report")).toBe(false);
    expect(maskPersonName("ანა ბერიძე")).toBe("ა. ბ.");
  });

  it("დეპარტამენტის ხელმძღვანელს ნაგულისხმევი გაყიდვები აქვს და ტოგლები მოქმედებს", () => {
    const grants = defaultGrants("department_head");
    expect(grants.modules).toEqual(["sales"]);
    expect(grants.can_export).toBe(true);
    expect(grants.can_view_pii).toBe(true);
    expect(grants.reports).toContain("cancellations_report");
    const head = {
      email: "head@biograpi.ge", role: "department_head", active: true, modules: ["sales"],
      reports: ["overview", "sales_report"], project_scope: ["HISNI"], can_export: false, can_view_pii: true,
      updated_at: "2026-12-12T00:00:00Z",
    };
    const access = effectiveAccess(head);
    expect(access?.role).toBe("department_head");
    expect(access?.manageUsers).toBe(false);
    expect(access?.canExport).toBe(false);
    expect(access?.canViewPii).toBe(true);
    expect(projectAllowed(head, "HISNI")).toBe(true);
    expect(projectAllowed(head, "GARDANI")).toBe(false);
    expect(canSeeReport(head, "sales_report")).toBe(true);
    expect(canSeeReport(head, "apartment_changes_report")).toBe(false);
    const stamped = accessCacheStamp(head);
    expect(stamped).toContain("department_head");
    expect(stamped).not.toBe(accessCacheStamp({ ...head, can_view_pii: false }));
    expect(stamped).not.toBe(accessCacheStamp({ ...head, project_scope: ["GARDANI"] }));
    expect(stamped).not.toBe(accessCacheStamp({ ...head, updated_at: "2026-12-13T00:00:00Z" }));
  });
});

describe("მილსადენი 3 და 4 KPI-ში არ შედის", () => {
  it("ეტაპი 30/31 სხვა კატეგორიაში გაუქმებას და ცვლილებას არ ამატებს", () => {
    const sale = row({ id: 1, project: "HISNI", contract_date: "2026-11-04", amount: 1000, sq_m: 10 });
    const cancel = row({ id: 2, project: "HISNI", stage_id: "30", grp: "cancel", deal_type: "cancel", stageName: "გაუქმება", contract_cancel_date: "2026-11-04", amount: 100, sq_m: 5 });
    const aliens = [3, 4].flatMap((category) => [
      row({ id: category * 10, project: "HISNI", category_id: category, stage_id: "30", grp: "cancel", deal_type: "cancel", stageName: "გაუქმება", contract_cancel_date: "2026-11-04", amount: 90000, sq_m: 80 }),
      row({ id: category * 10 + 1, project: "HISNI", category_id: category, stage_id: "31", grp: "change", deal_type: "change", stageName: "ბინის ცვლილება", change_date: "2026-11-04", amount: 80000, sq_m: 70 }),
    ]);
    for (const deal of aliens) {
      expect(isCancelDeal(deal)).toBe(false);
      expect(isChangeDeal(deal)).toBe(false);
      expect(isSaleDeal(deal)).toBe(false);
    }
    const [nov] = monthlyCancellationStats([sale, cancel, ...aliens], "2026-11-01", "2026-11-30");
    expect(nov.cancelCount).toBe(1);
    expect(nov.cancelValue).toBe(100);
    expect(nov.salesCount).toBe(1);
  });
});

describe("bitrix-sync — pending და პროდუქტის დუბლი", () => {
  it("ერთნაირი row_id ერთ ჩანაწერად იკეცება და ბოლო იმარჯვებს", () => {
    const rows = dedupeBy(
      [
        { row_id: 501, deal_id: 1, price: 10 },
        { row_id: 502, deal_id: 1, price: 20 },
        { row_id: 501, deal_id: 94921, price: 99 },
      ],
      (row) => row.row_id,
    );
    expect(rows).toEqual([
      { row_id: 501, deal_id: 94921, price: 99 },
      { row_id: 502, deal_id: 1, price: 20 },
    ]);
  });

  it("გადაფარული pending სიები უნიკალურად ერთდება და რიგი რჩება", () => {
    const undated = [45265, 94921, 63303];
    const modified = [100, 94921, 63303, 200];
    expect(mergePendingIds(undated, modified)).toEqual([45265, 94921, 63303, 100, 200]);
  });

  it("94921 ორჯერ რომ მოხვდეს, ერთი ჩანაწერი რჩება", () => {
    expect(mergePendingIds([94921], [94921])).toEqual([94921]);
    expect(mergePendingIds([], [94921, 94921])).toEqual([94921]);
    expect(dedupeBy([100, 94921, 94921], (id) => id)).toEqual([100, 94921]);
  });
});

describe("CSV ექსპორტი", () => {
  it("პერსონალური მონაცემის გარეშე სრული სახელი არ ჩანს და ფორმულა იჭრება", () => {
    const hidden = { email: "viewer@biograpi.ge", role: "viewer", active: true, can_view_pii: false, can_export: true };
    const visible = { ...hidden, can_view_pii: true };
    const masked = displayPersonName(hidden, "ნინო ბერიძე");
    expect(masked).toBe("ნ. ბ.");
    expect(masked).not.toContain("ბერიძე");
    expect(csvEscape(masked)).toBe("ნ. ბ.");
    expect(displayPersonalId(hidden, "01001001001")).not.toContain("01001001001");
    expect(csvEscape("=cmd")).toBe("'=cmd");
    expect(toCsv([[displayPersonName(hidden, "ნინო ბერიძე")]])).not.toContain("ბერიძე");
    expect(toCsv([[displayPersonName(visible, "=cmd")]])).toContain("'=cmd");
    expect(csvEscape("+cmd")).toBe("'+cmd");
    expect(csvEscape("-10+20")).toBe("'-10+20");
    expect(csvEscape("@sum")).toBe("'@sum");
    expect(csvEscape("\tcmd")).toBe("'\tcmd");
    expect(csvEscape("\rcmd")).toBe("'\rcmd");
    expect(csvEscape(-10)).toBe("-10");
    expect(toCsv([["=cmd", "ნ. ბ."]]).includes("'=cmd")).toBe(true);
  });
});
