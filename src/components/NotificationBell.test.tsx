// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  salesData: vi.fn(),
  bookingReads: vi.fn(async () => [] as number[]),
}));

vi.mock("../auth", () => ({
  useAuth: () => ({
    profile: {
      id: "u1",
      email: "g.dvali@biograpi.ge",
      role: "super_admin",
      active: true,
      modules: ["sales"],
      reports: ["booking_sla"],
      project_scope: [],
      can_export: true,
      can_view_pii: true,
    },
  }),
}));

vi.mock("../lib/api", () => ({
  api: {
    salesData: h.salesData,
    bookingReads: h.bookingReads,
    markBookingReads: vi.fn(),
  },
}));

import { NotificationBell } from "./NotificationBell";

let root: Root | null = null;

async function openBell() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(NotificationBell)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const button = document.querySelector(".bell-btn") as HTMLButtonElement;
  await act(async () => { button.click(); });
  return button;
}

beforeEach(() => {
  h.salesData.mockReset();
  h.bookingReads.mockReset();
  h.bookingReads.mockResolvedValue([]);
});

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = "";
});

const emptySales = {
  deals: [],
  history: [],
  products: [],
  tasks: [],
  stages: [],
  holidays: [],
  fieldMap: [],
  settings: { project_aliases: {} },
};

describe("შეტყობინების ზარი", () => {
  it("ჩატვირთვის შეცდომაზე აჩვენებს ქართულ გაფრთხილებას და არ ამბობს რომ დარღვევა არ არის", async () => {
    h.salesData.mockRejectedValue(new Error("deals_safe: canceling statement due to statement timeout"));
    const button = await openBell();
    expect(button.getAttribute("aria-label")).toContain("ვერ ჩაიტვირთა");
    expect(document.body.textContent).toContain("ჯავშნის მონაცემები ვერ ჩაიტვირთა");
    expect(document.body.textContent).not.toContain("აქტიური დარღვევა არ არის");
    expect(document.querySelector(".bell-error")).not.toBeNull();
  });

  it("ცარიელ წარმატებულ პასუხზე კვლავ წერს რომ დარღვევა არ არის", async () => {
    h.salesData.mockResolvedValue(emptySales);
    await openBell();
    expect(document.body.textContent).toContain("აქტიური დარღვევა არ არის");
    expect(document.querySelector(".bell-error")).toBeNull();
  });
});
