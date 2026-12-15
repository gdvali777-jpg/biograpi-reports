// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  salesData: vi.fn(),
  bookingReads: vi.fn(async () => [] as number[]),
  notificationReads: vi.fn(async () => [] as string[]),
  markNotificationsRead: vi.fn(async () => {}),
  go: vi.fn(),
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
    bookingNotices: h.salesData,
    bookingReads: h.bookingReads,
    notificationReads: h.notificationReads,
    markNotificationsRead: h.markNotificationsRead,
    markBookingReads: vi.fn(),
  },
}));

vi.mock("../router", () => ({
  go: h.go,
}));

import { NotificationBell } from "./NotificationBell";

let root: Root | null = null;

async function openBell() {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(NotificationBell)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const button = document.querySelector(".bell-btn") as HTMLButtonElement;
  await act(async () => { button.click(); });
  return button;
}

async function click(el: Element | null | undefined) {
  if (!el) throw new Error("ელემენტი არ მოიძებნა");
  await act(async () => {
    (el as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function tab(which: "unread" | "read") {
  return [...document.querySelectorAll('[role="tab"]')].find((el) => (
    which === "unread" ? el.textContent?.startsWith("წაუკითხავი") : el.textContent === "წაკითხული"
  )) as HTMLButtonElement;
}

function buttonByText(text: string) {
  return [...document.querySelectorAll("button")].find((el) => el.textContent === text) as HTMLButtonElement | undefined;
}

beforeEach(() => {
  h.salesData.mockReset();
  h.bookingReads.mockReset();
  h.bookingReads.mockResolvedValue([]);
  h.notificationReads.mockReset();
  h.notificationReads.mockResolvedValue([]);
  h.markNotificationsRead.mockReset();
  h.markNotificationsRead.mockResolvedValue(undefined);
  h.go.mockReset();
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

const stage = {
  id: "UC_CJOUU6",
  name: "ბინის დაჯავშნა",
  sort: 1,
  semantics: "P",
  grp: "booked",
  category_id: 0,
  color: null,
  grp_locked: false,
};

function breachDeal(id: number, bookedAt: string, history: { stage_id: string; created_time: string; category_id?: number }[] = []) {
  const steps = history.length ? history : [{ stage_id: "UC_CJOUU6", created_time: bookedAt, category_id: 0 }];
  return {
    deal: {
      id,
      category_id: 0,
      stage_id: "UC_CJOUU6",
      booked_at: bookedAt,
      project_raw: "HISNI",
      floor: "5",
      apartment: String(id),
      apartment_no: String(id),
      assigned_name: "მენეჯერი ა",
      contact_name: "ნინო ბერიძე",
    },
    history: steps.map((row, index) => ({
      id: id * 100 + index,
      deal_id: id,
      type_id: 2,
      category_id: 0,
      ...row,
    })),
  };
}

function salesFrom(items: ReturnType<typeof breachDeal>[]) {
  return {
    ...emptySales,
    stages: [stage],
    deals: items.map((item) => item.deal),
    history: items.flatMap((item) => item.history),
  };
}

describe("შეტყობინების ზარი", () => {
  it("ჩატვირთვის შეცდომაზე აჩვენებს ქართულ გაფრთხილებას და ცარიელ მდგომარეობას არ წერს", async () => {
    h.salesData.mockRejectedValue(new Error("deals_safe: canceling statement due to statement timeout"));
    const button = await openBell();
    expect(button.getAttribute("aria-label")).toContain("ვერ ჩაიტვირთა");
    expect(document.body.textContent).toContain("ჯავშნის მონაცემები ვერ ჩაიტვირთა");
    expect(document.body.textContent).not.toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    expect(document.body.textContent).not.toContain("წაკითხული ნოტიფიკაცია არ არის");
    expect(document.body.textContent).not.toContain("აქტიური დარღვევა არ არის");
    expect(document.querySelector(".bell-error")).not.toBeNull();
  });

  it("ცარიელ წარმატებულ პასუხზე წაუკითხავის ცარიელ მდგომარეობას წერს", async () => {
    h.salesData.mockResolvedValue(emptySales);
    await openBell();
    expect(document.body.textContent).toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    expect(document.querySelector(".bell-error")).toBeNull();
    expect(document.querySelector(".bell-badge")).toBeNull();
  });

  it("პანელი ყოველთვის წაუკითხავ ჩანართზე იხსნება", async () => {
    h.salesData.mockResolvedValue(emptySales);
    const button = await openBell();
    expect(tab("unread").getAttribute("aria-selected")).toBe("true");
    expect(document.body.textContent).toContain("წაუკითხავი (0)");
    await click(tab("read"));
    expect(tab("read").getAttribute("aria-selected")).toBe("true");
    await click(button);
    await click(button);
    expect(tab("unread").getAttribute("aria-selected")).toBe("true");
    expect(tab("read").getAttribute("aria-selected")).toBe("false");
  });

  it("ბეჯი მხოლოდ წაუკითხავს თვლის, 0-ზე იმალება და 99-ს აჭარბებს", async () => {
    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-01T10:00:00+04:00")]));
    await openBell();
    expect(document.querySelector(".bell-badge")?.textContent).toBe("1");
    expect(document.body.textContent).toContain("წაუკითხავი (1)");

    h.notificationReads.mockResolvedValue(["booking_sla:42:2026-11-01"]);
    await openBell();
    expect(document.querySelector(".bell-badge")).toBeNull();
    expect(document.body.textContent).toContain("წაუკითხავი (0)");

    const many = Array.from({ length: 100 }, (_, index) => breachDeal(index + 1, "2026-10-01T10:00:00+04:00"));
    h.notificationReads.mockResolvedValue([]);
    h.salesData.mockResolvedValue(salesFrom(many));
    await openBell();
    expect(document.querySelector(".bell-badge")?.textContent).toBe("99+");
    expect(document.body.textContent).toContain("წაუკითხავი (100)");
  });

  it("ჩანაწერზე დაჭერა კითხულად მონიშნავს, პანელს ხურავს და ანგარიშზე გადადის", async () => {
    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-01T10:00:00+04:00")]));
    const button = await openBell();
    await click(document.querySelector(".bell-jump"));
    expect(h.markNotificationsRead).toHaveBeenCalledTimes(1);
    expect(h.markNotificationsRead).toHaveBeenCalledWith(["booking_sla:42:2026-11-01"]);
    expect(h.go).toHaveBeenCalledWith("/sales/booking?sla=breach&deal=42");
    expect(document.querySelector(".bell-panel")).toBeNull();
    expect(document.querySelector(".bell-badge")).toBeNull();
    await click(button);
    expect(document.body.textContent).toContain("წაუკითხავი (0)");
    expect(document.body.textContent).toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    await click(tab("read"));
    expect(document.body.textContent).toContain("HISNI");
    expect(document.body.textContent).toContain("ბინის დაჯავშნა");
    expect(buttonByText("წაკითხვა")).toBeUndefined();
  });

  it("წაკითხვის ღილაკი პანელს ღიას ტოვებს და ჩანაწერს წაკითხულში გადააქვს", async () => {
    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-01T10:00:00+04:00")]));
    await openBell();
    await click(buttonByText("წაკითხვა"));
    expect(document.querySelector(".bell-panel")).not.toBeNull();
    expect(h.go).not.toHaveBeenCalled();
    expect(h.markNotificationsRead).toHaveBeenCalledWith(["booking_sla:42:2026-11-01"]);
    expect(document.body.textContent).toContain("წაუკითხავი (0)");
    expect(document.body.textContent).toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    expect(document.querySelector(".bell-badge")).toBeNull();
    await click(tab("read"));
    expect(document.querySelector(".bell-list li.read")).not.toBeNull();
    expect(document.body.textContent).toContain("HISNI");
    expect(buttonByText("წაკითხვა")).toBeUndefined();
  });

  it("ყველას წაკითხვა ერთ მოთხოვნაში მონიშნავს და ბეჯს ხსნის", async () => {
    h.salesData.mockResolvedValue(salesFrom([
      breachDeal(1, "2026-10-01T10:00:00+04:00"),
      breachDeal(2, "2026-11-01T10:00:00+04:00"),
    ]));
    await openBell();
    await click(buttonByText("ყველას წაკითხვა"));
    expect(h.markNotificationsRead).toHaveBeenCalledTimes(1);
    expect(h.markNotificationsRead).toHaveBeenCalledWith([
      "booking_sla:1:2026-10-01",
      "booking_sla:2:2026-11-01",
    ]);
    expect(document.body.textContent).toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    expect(document.querySelector(".bell-badge")).toBeNull();
    expect((buttonByText("ყველას წაკითხვა") as HTMLButtonElement).disabled).toBe(true);
    await click(tab("read"));
    expect(document.body.textContent).toContain("№ 1");
    expect(document.body.textContent).toContain("№ 2");
  });

  it("ორივე ჩანართს თავისი ცარიელი მდგომარეობა აქვს", async () => {
    h.salesData.mockResolvedValue(emptySales);
    await openBell();
    expect(document.body.textContent).toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    expect(document.body.textContent).not.toContain("წაკითხული ნოტიფიკაცია არ არის");
    await click(tab("read"));
    expect(document.body.textContent).toContain("წაკითხული ნოტიფიკაცია არ არის");
    expect(document.body.textContent).not.toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    expect(buttonByText("ყველას წაკითხვა")).toBeUndefined();
  });

  it("წაკითხული სერია დღეების ზრდაზე აღარ ბრუნდება, ახალი სერია კი წაუკითხავია", async () => {
    const oldKey = "booking_sla:42:2026-11-11";
    h.notificationReads.mockResolvedValue([oldKey]);
    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-11T10:00:00+04:00")]));
    await openBell();
    expect(document.querySelector(".bell-badge")).toBeNull();
    expect(document.body.textContent).toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    await click(tab("read"));
    expect(document.body.textContent).toContain("HISNI");

    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-11T10:00:00+04:00", [
      { stage_id: "UC_71FU45", created_time: "2026-11-01T10:00:00+04:00" },
      { stage_id: "UC_CJOUU6", created_time: "2026-11-11T10:00:00+04:00" },
      { stage_id: "UC_71FU45", created_time: "2026-11-21T10:00:00+04:00" },
      { stage_id: "UC_CJOUU6", created_time: "2026-12-09T10:00:00+04:00" },
    ])]));
    await openBell();
    expect(document.querySelector(".bell-badge")?.textContent).toBe("1");
    expect(document.body.textContent).toContain("წაუკითხავი (1)");
    expect(h.notificationReads).toHaveBeenCalled();
  });

  it("შენახვის შეცდომა აბრუნებს ჩანაწერს და ქართულ შეცდომას წერს", async () => {
    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-01T10:00:00+04:00")]));
    h.markNotificationsRead.mockRejectedValue(new Error("upsert failed"));
    await openBell();
    await click(buttonByText("წაკითხვა"));
    expect(document.body.textContent).toContain("შენახვა ვერ მოხერხდა, სცადეთ თავიდან");
    expect(document.body.textContent).toContain("HISNI");
    expect(document.querySelector(".bell-badge")?.textContent).toBe("1");
    expect(document.body.textContent).toContain("წაუკითხავი (1)");
    expect(document.querySelector(".bell-panel")).not.toBeNull();
  });

  it("ძველი წაკითხვა ერთხელ გადმოაქვს ახალ გასაღებში", async () => {
    h.bookingReads.mockResolvedValue([42]);
    h.notificationReads.mockResolvedValue([]);
    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-01T10:00:00+04:00")]));
    await openBell();
    expect(h.markNotificationsRead).toHaveBeenCalledTimes(1);
    expect(h.markNotificationsRead).toHaveBeenCalledWith(["booking_sla:42:2026-11-01"]);
    expect(document.querySelector(".bell-badge")).toBeNull();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(h.markNotificationsRead).toHaveBeenCalledTimes(1);
    await click(tab("read"));
    expect(document.body.textContent).toContain("HISNI");

    h.markNotificationsRead.mockClear();
    h.notificationReads.mockResolvedValue(["booking_sla:42:2026-11-01"]);
    await openBell();
    expect(h.markNotificationsRead).not.toHaveBeenCalled();
  });

  it("წაკითხვის სტატუსის შეცდომა გაფრთხილებაა და ცარიელ სიად არ იკითხება", async () => {
    h.salesData.mockResolvedValue(salesFrom([breachDeal(42, "2026-11-01T10:00:00+04:00")]));
    h.notificationReads.mockRejectedValue(new Error("permission denied"));
    const button = await openBell();
    expect(button.getAttribute("aria-label")).toContain("წაკითხვის სტატუსი ვერ ჩაიტვირთა");
    expect(document.body.textContent).toContain("წაკითხვის სტატუსი ვერ ჩაიტვირთა");
    expect(document.body.textContent).toContain("HISNI");
    expect(document.body.textContent).not.toContain("წაუკითხავი ნოტიფიკაცია არ არის");
    expect(document.body.textContent).not.toContain("წაკითხული ნოტიფიკაცია არ არის");
  });
});
