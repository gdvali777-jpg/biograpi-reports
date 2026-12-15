// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContactDealsReport } from "../../lib/contactDeals";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  report: vi.fn(),
  download: vi.fn(),
  profile: {
    id: "u1", email: "viewer@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: [],
    project_scope: [], can_export: false, can_view_pii: false,
  } as Record<string, unknown>,
}));

vi.mock("../../auth", () => ({ useAuth: () => ({ profile: h.profile }) }));
vi.mock("../../lib/api", () => ({ api: { contactDealsReport: h.report } }));
vi.mock("../../lib/format", async (orig) => ({ ...(await orig<typeof import("../../lib/format")>()), downloadCsv: h.download }));

import { ContactDeals } from "./ContactDeals";

const NAME = "სატესტო სახელი";

function payload(pii: boolean, overrides: Partial<ContactDealsReport["meta"]> = {}): ContactDealsReport {
  const d = (deal_id: number, stage_id: string, stage_name: string, is_trigger: boolean, stage_at: string, fallback = false) => ({
    deal_id, stage_id, stage_name, is_trigger, project_raw: "HISNI", block: null, floor: "4", apartment_no: null,
    price_usd: 120000, manager: "მენეჯერი ა", stage_at, stage_at_is_fallback: fallback,
  });
  return {
    meta: { can_view_pii: pii, from: null, to: null, basis: "stage_entered_at", total_contacts: 2, truncated: false, cap: 3000, trigger_stage_ids: ["UC_C7O4PK", "27"], fallback_trigger_deals: 1, generated_at: null, ...overrides },
    contacts: [
      { contact_id: 12345, contact_name: pii ? NAME : null, deal_count: 2, trigger_stages: ["UC_C7O4PK"], has_contracted: false, flagged: true, last_trigger_at: "2026-12-10T08:00:00Z",
        deals: [d(1002, "UC_C7O4PK", "გაფორმდა სხვა ბინა", true, "2026-12-10T08:00:00Z", true), d(1001, "NEW", "დაინტერესებული კლიენტები", false, "2026-11-01T08:00:00Z")] },
      { contact_id: 67890, contact_name: pii ? "მეორე სახელი" : null, deal_count: 2, trigger_stages: ["27"], has_contracted: true, flagged: false, last_trigger_at: "2026-12-05T08:00:00Z",
        deals: [d(2002, "WON", "დასრულება", false, "2026-12-07T08:00:00Z"), d(2001, "27", "სხვა ბინა დაჯავშნა.", true, "2026-12-05T08:00:00Z")] },
    ],
  };
}

let root: Root | null = null;

async function mount() {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(ContactDeals, { portal: "https://crm.biograpi.ge" })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

async function click(el: Element | null | undefined) {
  if (!el) throw new Error("ელემენტი არ მოიძებნა");
  await act(async () => { (el as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)); });
}

const buttons = (text: string) => [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes(text));
const mobileHeads = () => [...document.querySelectorAll(".cd-card-head")] as HTMLButtonElement[];
const chevrons = () => [...document.querySelectorAll(".cd-chev")] as HTMLButtonElement[];

beforeEach(() => {
  h.report.mockReset();
  h.download.mockReset();
  h.profile = { id: "u1", email: "viewer@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: [], project_scope: [], can_export: false, can_view_pii: false };
});
afterEach(() => { act(() => { root?.unmount(); }); root = null; });

describe("ContactDeals", () => {
  it("PII-ს გარეშე: „კონტაქტი #12345“, სახელი არსად, ექსპორტი დამალულია", async () => {
    h.report.mockResolvedValue(payload(false));
    await mount();
    expect(document.body.textContent).toContain("თვე — ტრიგერ-ეტაპზე გადასვლის თარიღით");
    expect(document.body.textContent).toContain("კონტაქტი #12345");
    expect(document.body.textContent).not.toContain(NAME);
    expect(buttons("CSV")).toHaveLength(0);
  });

  it("KPI-ების რიგი, % და დროშის ბარათი ფილტრავს", async () => {
    h.report.mockResolvedValue(payload(false));
    await mount();
    const labels = [...document.querySelectorAll(".cd-kpi .label")].map((x) => x.textContent?.replace("⚠", "").trim());
    expect(labels).toEqual(["ტრიგერ-კონტაქტები", "ფაქტობრივად გაფორმებული", "შესამოწმებელი"]);
    expect(document.querySelector(".cd-kpis")?.textContent).toContain("50.0%");
    const flagCard = document.querySelector(".cd-kpi-flag") as HTMLButtonElement;
    await click(flagCard);
    expect(flagCard.getAttribute("aria-pressed")).toBe("true");
    expect(mobileHeads()).toHaveLength(1);
    expect((document.querySelector(".cd-chip") as HTMLElement).getAttribute("aria-pressed")).toBe("true");
    // KPI ჩიპით არ იცვლება
    expect(document.querySelector(".cd-kpis")?.textContent).toContain("50.0%");
    await click(document.querySelector(".cd-chip"));
    expect(mobileHeads()).toHaveLength(2);
  });

  it("მობილური ბარათის სათაური ერთი button-ია aria-expanded-ით; რამდენიმე ერთად იხსნება", async () => {
    h.report.mockResolvedValue(payload(false));
    await mount();
    const [first, second] = mobileHeads();
    expect(first.tagName).toBe("BUTTON");
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(first.getAttribute("aria-controls")!)).toBeTruthy();
    await click(first);
    await click(second);
    expect(mobileHeads().map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", "true"]);
    const firstBody = document.getElementById(first.getAttribute("aria-controls")!)!;
    expect(firstBody.textContent).toContain("აქვს „გაფორმდა სხვა ბინა“, ხელშეკრულება ვერ მოიძებნა");
    expect(firstBody.textContent).toContain("ეტაპის თარიღი");
    expect(firstBody.textContent).toContain("(შექმნის თარიღი)");
    expect(firstBody.textContent).toContain("HISNI · ბლ. — / სართ. 4 / № —");
    const link = firstBody.querySelector("a.cd-bitrix") as HTMLAnchorElement;
    expect(link.textContent).toContain("Bitrix-ში გახსნა ↗");
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
    expect(link.href).toBe("https://crm.biograpi.ge/crm/deal/details/1002/");
  });

  it("დესკტოპი: ისარი aria-controls-ით, შიდა ცხრილი ახლიდან ძველისკენ, ტრიგერის ნიშანი, ყველას გაშლა / აკეცვა", async () => {
    h.report.mockResolvedValue(payload(false));
    await mount();
    const [chev] = chevrons();
    expect(chev.getAttribute("aria-controls")).toBe("cd-row-12345");
    await click(chev);
    const inner = document.getElementById("cd-row-12345")!;
    expect(inner.hidden).toBe(false);
    const rows = [...inner.querySelectorAll(".cd-inner-table > tbody > tr")];
    expect(rows.map((r) => r.querySelector(".pill")?.textContent)).toEqual(["გაფორმდა სხვა ბინა", "დაინტერესებული კლიენტები"]);
    expect(rows[0].className).toContain("cd-trigger");
    expect(rows[0].textContent).toContain("ტრიგერი");
    await click(buttons("ყველას გაშლა")[0]);
    expect(chevrons().every((b) => b.getAttribute("aria-expanded") === "true")).toBe(true);
    await click(buttons("ყველას აკეცვა")[0]);
    expect(chevrons().every((b) => b.getAttribute("aria-expanded") === "false")).toBe(true);
  });

  it("დროშა: ⚠ ტექსტით და tooltip-ით; ეტაპის კოდი არ ჩანს", async () => {
    h.report.mockResolvedValue(payload(false));
    await mount();
    await click(buttons("ყველას გაშლა")[0]);
    const flag = document.querySelector(".cd-flag") as HTMLElement;
    expect(flag.textContent).toContain("⚠");
    expect(flag.textContent).toContain("შესამოწმებელი");
    expect(flag.title).toBe("აქვს „გაფორმდა სხვა ბინა“, ხელშეკრულება ვერ მოიძებნა");
    const visible = document.querySelector(".cd")!.textContent!;
    for (const code of ["UC_C7O4PK", "UC_JZUOYF", "WON"]) expect(visible).not.toContain(code);
    expect(document.body.textContent).toContain("1 გარიგებას ეტაპის ისტორია არ აქვს");
  });

  it("ფილტრები (N) ღილაკი ითვლის აქტიურ ფილტრებს; ეტაპის ფილტრში მხოლოდ ტრიგერ-ეტაპებია", async () => {
    h.report.mockResolvedValue(payload(false));
    await mount();
    const btn = buttons("ფილტრები (")[0];
    expect(btn.textContent).toBe("ფილტრები (0)");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    const stage = document.querySelector('select[aria-label="ტრიგერ-ეტაპი"]') as HTMLSelectElement;
    expect([...stage.options].map((o) => o.textContent)).toEqual(["ტრიგერ-ეტაპი: ყველა", "გაფორმდა სხვა ბინა", "სხვა ბინა დაჯავშნა."]);
    await act(async () => {
      stage.value = "27";
      stage.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(buttons("ფილტრები (")[0].textContent).toBe("ფილტრები (1)");
    expect(mobileHeads().map((b) => b.textContent)).toEqual([expect.stringContaining("კონტაქტი #67890")]);
    // ეტაპი KPI-ს ცვლის (1 კონტაქტი, 100% გაფორმებული, 0% შესამოწმებელი); ჩიპი ამ რიცხვებს აღარ ცვლის.
    const kpiCards = () => [...document.querySelectorAll(".cd-kpi")].map((el) => el.textContent ?? "");
    expect(kpiCards()[1]).toContain("100.0%");
    expect(kpiCards()[2]).toContain("0.0%");
    expect(kpiCards()[2]).not.toContain("100.0%");
    expect(kpiCards()[2]).not.toContain("50.0%");
    await click(document.querySelector(".cd-chip"));
    expect(kpiCards()[1]).toContain("100.0%");
    expect(kpiCards()[2]).toContain("0.0%");
    expect(kpiCards()[2]).not.toContain("50.0%");
    expect(mobileHeads()).toHaveLength(0);
  });

  it("ცარიელი მდგომარეობები", async () => {
    h.report.mockResolvedValue({ ...payload(false), contacts: [] });
    await mount();
    expect(document.body.textContent).toContain("ამ პერიოდში ტრიგერ-კონტაქტი არ არის");
    const p = payload(false);
    h.report.mockResolvedValue({ ...p, contacts: p.contacts.filter((c) => !c.flagged) });
    await mount();
    await click(document.querySelector(".cd-chip"));
    expect(document.body.textContent).toContain("შესამოწმებელი კონტაქტი არ არის");
  });

  it("შეცდომა: ტექსტი + თავიდან ცდა, ცარიელი მდგომარეობის ტექსტი არ ჩანს", async () => {
    h.report.mockRejectedValueOnce(new Error("ქსელი"));
    await mount();
    expect(document.body.textContent).toContain("ანგარიშის ჩატვირთვა ვერ მოხერხდა");
    expect(document.body.textContent).not.toContain("ამ პერიოდში ტრიგერ-კონტაქტი არ არის");
    h.report.mockResolvedValue(payload(false));
    await click(buttons("თავიდან ცდა")[0]);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(document.body.textContent).toContain("კონტაქტი #12345");
    expect(h.report).toHaveBeenCalledTimes(2);
  });

  it("ჩატვირთვა და 3000-იანი ზღვრის შეტყობინება", async () => {
    h.report.mockReturnValue(new Promise(() => {}));
    await mount();
    expect(document.body.textContent).toContain("კონტაქტები იტვირთება");
    h.report.mockResolvedValue(payload(false, { truncated: true }));
    await mount();
    expect(document.body.textContent).toContain("ნაჩვენებია პირველი 3000 კონტაქტი — შეავიწროვეთ პერიოდი");
  });

  it("PII + ექსპორტი: სახელი ჩანს და CSV ფილტრირებულ სიას იღებს", async () => {
    h.profile = { ...h.profile, can_export: true, can_view_pii: true };
    h.report.mockResolvedValue(payload(true));
    await mount();
    expect(document.body.textContent).toContain(NAME);
    await click(buttons("CSV ექსპორტი")[0]);
    expect(h.download).toHaveBeenCalledTimes(1);
    const rows = h.download.mock.calls[0][1] as unknown[][];
    expect(rows).toHaveLength(5);
    expect(rows[1][1]).toBe(NAME);
  });

  it("ექსპორტი PII-ს გარეშე: სახელის ნაცვლად „კონტაქტი #ID“", async () => {
    h.profile = { ...h.profile, can_export: true, can_view_pii: false };
    h.report.mockResolvedValue(payload(false));
    await mount();
    await click(buttons("CSV ექსპორტი")[0]);
    const rows = h.download.mock.calls[0][1] as unknown[][];
    expect(JSON.stringify(rows)).not.toContain(NAME);
    expect(rows[1][1]).toBe("კონტაქტი #12345");
  });

  it("RPC-ს გადაეცემა მიმდინარე თვის თბილისის დღეები", async () => {
    h.report.mockResolvedValue(payload(false));
    await mount();
    const [from, to] = h.report.mock.calls[0];
    expect(from).toMatch(/^\d{4}-\d{2}-01$/);
    expect(to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const period = document.querySelector('select[aria-label="პერიოდი"]') as HTMLSelectElement;
    await act(async () => {
      period.value = "all";
      period.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(h.report).toHaveBeenCalledTimes(2);
    expect(h.report.mock.calls[1]).toEqual(["", ""]);
  });

  it("ფანჯრის გარეთა ტრიგერი კონტექსტად ჩანს და „ტრიგერი“ ნიშანს არ იღებს", async () => {
    const deal = (deal_id: number, stage_id: string, stage_name: string, is_trigger: boolean, stage_at: string, fallback = false) => ({
      deal_id, stage_id, stage_name, is_trigger, project_raw: "HISNI", block: null, floor: "4", apartment_no: null,
      price_usd: 100000, manager: "მენეჯერი ა", stage_at, stage_at_is_fallback: fallback,
    });
    h.report.mockResolvedValue({
      meta: { can_view_pii: false, from: "2026-11-01", to: "2026-11-30", basis: "stage_entered_at", total_contacts: 1, truncated: false, cap: 3000, trigger_stage_ids: ["UC_C7O4PK", "27"], fallback_trigger_deals: 1, generated_at: null },
      contacts: [{
        contact_id: 76001, contact_name: null, deal_count: 4, trigger_stages: ["UC_C7O4PK", "27"], has_contracted: false, flagged: true,
        last_trigger_at: "2026-12-05T08:00:00Z",
        deals: [
          deal(30, "27", "სხვა ბინა დაჯავშნა.", true, "2026-12-05T08:00:00Z"),
          deal(20, "UC_C7O4PK", "გაფორმდა სხვა ბინა", true, "2026-11-10T08:00:00Z"),
          deal(10, "27", "სხვა ბინა დაჯავშნა.", true, "2026-10-02T08:00:00Z", true),
          deal(40, "WON", "დასრულება", false, "2026-11-20T08:00:00Z"),
        ],
      }],
    });
    await mount();
    const period = document.querySelector('select[aria-label="პერიოდი"]') as HTMLSelectElement;
    await act(async () => {
      period.value = "custom";
      period.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const setDate = (el: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const from = document.querySelector('input[aria-label="დან"]') as HTMLInputElement;
    const to = document.querySelector('input[aria-label="მდე"]') as HTMLInputElement;
    await act(async () => {
      setDate(from, "2026-11-01");
      setDate(to, "2026-11-30");
      await new Promise((r) => setTimeout(r, 0));
    });
    const kpis = document.querySelector(".cd-kpis")?.textContent ?? "";
    expect(kpis).toContain("ტრიგერ-კონტაქტები");
    expect(kpis).not.toContain("C7");
    expect(document.body.textContent).toContain("4");
    expect(document.body.textContent).toContain("4 გარიგება");
    expect(document.body.textContent).toContain("10.11.2026");
    expect(document.body.textContent).not.toContain("05.12.2026");
    expect(document.body.textContent).not.toContain("1 გარიგებას ეტაპის ისტორია არ აქვს");
    const badges = [...document.querySelectorAll(".cd-badge")].map((el) => el.textContent);
    expect(badges).toEqual(["გაფორმდა სხვა ბინა"]);
    await click(chevrons()[0]);
    const rows = [...document.querySelectorAll(".cd-inner-table > tbody > tr")];
    expect(rows).toHaveLength(4);
    const tagged = rows.filter((row) => row.textContent?.includes("ტრიგერი"));
    expect(tagged).toHaveLength(1);
    expect(tagged[0].textContent).toContain("გაფორმდა სხვა ბინა");
    expect(tagged[0].textContent).toContain("10.11.2026");
    expect(rows.filter((row) => row.className.includes("cd-trigger"))).toHaveLength(1);
    const outside = rows.filter((row) => row.textContent?.includes("05.12.2026") || row.textContent?.includes("02.10.2026"));
    expect(outside).toHaveLength(2);
    expect(outside.every((row) => !row.textContent?.includes("ტრიგერი"))).toBe(true);
    expect(document.body.textContent).not.toContain("1 გარიგებას ეტაპის ისტორია არ აქვს");
    const minis = [...document.querySelectorAll(".cd-mini")];
    expect(minis).toHaveLength(4);
    expect(minis.filter((el) => el.className.includes("cd-trigger"))).toHaveLength(1);
    expect(minis.filter((el) => el.textContent?.includes("ტრიგერი"))).toHaveLength(1);
  });
});
