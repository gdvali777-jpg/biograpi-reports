// @vitest-environment jsdom
/// <reference types="vite/client" />
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import viewRaw from "./ContactDeals.tsx?raw";
import libRaw from "../../lib/contactDeals.ts?raw";
import demoRaw from "../../lib/contactDealsDemo.ts?raw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  profile: {} as Record<string, unknown>,
  salesData: vi.fn(() => new Promise(() => {})),
  report: vi.fn(async () => ({ meta: { can_view_pii: false, from: null, to: null, basis: "stage_entered_at", total_contacts: 0, truncated: false, cap: 3000, trigger_stage_ids: ["UC_C7O4PK", "27"], fallback_trigger_deals: 0, generated_at: null }, contacts: [] })),
  go: vi.fn(),
}));

vi.mock("../../auth", () => ({ useAuth: () => ({ profile: h.profile }) }));
vi.mock("../../lib/api", () => ({ api: { salesData: h.salesData, contactDealsReport: h.report } }));
vi.mock("../../router", () => ({ go: h.go }));

import { SalesPage } from "./SalesPage";

let root: Root | null = null;
async function mount(tab: string) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(SalesPage, { tab })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const tabs = () => [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent);

beforeEach(() => { h.go.mockReset(); h.report.mockClear(); });
afterEach(() => { act(() => { root?.unmount(); }); root = null; });

describe("გაყიდვები — კონტაქტის გარიგებები ჩანართი", () => {
  it("ჩანს sales მოდულით და contact_deals გასაღებით (15.12.2026-დან გასაღები სავალდებულოა)", async () => {
    h.profile = { email: "v@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: ["contact_deals"], project_scope: [], can_export: false, can_view_pii: false };
    await mount("contact_deals");
    // 19.12.2026: ორი ზოლი — ჯგუფი „გარიგებები“ და მისი ერთადერთი ხილული ჩანართი.
    expect(tabs()).toEqual(["გარიგებები", "კონტაქტის გარიგებები"]);
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(h.go).not.toHaveBeenCalled();
    // გაყიდვების საერთო ჩატვირთვას არ ელოდება და საერთო ფილტრის ზოლი არ ჩანს
    expect(document.body.textContent).not.toContain("მონაცემები იტვირთება");
    expect(document.querySelectorAll('select[aria-label="ეტაპის ჯგუფი"]')).toHaveLength(0);
  });

  it("სუპერ ადმინს ოთხი ჯგუფი აქვს; „გარიგებებში“ ხუთი ჩანართი, ბოლო — კონტაქტის გარიგებები", async () => {
    h.profile = { email: "g.dvali@biograpi.ge", role: "super_admin", active: true, modules: ["sales"], reports: [], project_scope: [] };
    await mount("contact_deals");
    expect(tabs().slice(0, 4)).toEqual(["მიმოხილვა", "გარიგებები", "ჯავშანი / SLA", "ლიდები"]);
    expect(tabs().slice(4)).toEqual(["გარიგებები", "გაყიდვების რეპორტი", "გაუქმებები", "ბინის ცვლილება", "კონტაქტის გარიგებები"]);
    // ჯგუფზე დაჭერა ხსნის მის პირველ ჩანართს; Cold Leads — „ლიდები“ ჯგუფში, ძველი ბმულით
    act(() => { (document.querySelectorAll('[role="tab"]')[3] as HTMLButtonElement).click(); });
    expect(h.go).toHaveBeenCalledWith("/sales/cold_leads");
  });

  it("contact_deals გასაღების გარეშე ჩანართი არ ჩანს და RPC არ იძახება", async () => {
    h.profile = { email: "v@biograpi.ge", role: "viewer", active: true, modules: ["sales"], reports: ["overview"], project_scope: [], can_export: false, can_view_pii: false };
    await mount("contact_deals");
    expect(tabs()).not.toContain("კონტაქტის გარიგებები");
    expect(h.report).not.toHaveBeenCalled();
  });

  it("sales მოდულის გარეშე ჩანართი არ ჩანს და RPC არ იძახება", async () => {
    h.profile = { email: "m@biograpi.ge", role: "viewer", active: true, modules: ["marketing"], reports: ["overview"], project_scope: [] };
    await mount("contact_deals");
    expect(tabs()).not.toContain("კონტაქტის გარიგებები");
    expect(h.report).not.toHaveBeenCalled();
  });
});

describe("ტექსტი", () => {
  const files = [viewRaw, libRaw, demoRaw];

  it("„ძაბრი“, არა „ფანელი“; ფიქსირებული საბტაიტლი", () => {
    for (const f of files) expect(f).not.toContain("ფანელ");
    expect(libRaw).toContain("თვე — ტრიგერ-ეტაპზე გადასვლის თარიღით");
  });
});
