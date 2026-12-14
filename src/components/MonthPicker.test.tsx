// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { monthBounds } from "../lib/marketingPeriod";
import { buildMonthGroups } from "../lib/monthPicker";
import { salesPeriodRange, salesQueryFromDays } from "../lib/salesRange";
import { MonthPicker } from "./MonthPicker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const JAN_2027 = new Date("2027-01-01T00:00:00Z");

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render(onChange = vi.fn()) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(createElement(MonthPicker, {
      ariaLabel: "თვე",
      groups: buildMonthGroups(new Date()),
      value: "2027-01",
      onChange,
      extra: [
        { value: "30", label: "ბოლო 30 დღე" },
        { value: "month", label: "მიმდინარე თვე" },
      ],
    }));
  });
  return onChange;
}

async function click(el: Element) {
  await act(async () => { (el as HTMLElement).click(); });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(JAN_2027);
});

afterEach(() => {
  act(() => { root?.unmount(); });
  host?.remove();
  root = null;
  host = null;
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("MonthPicker 2027-01-01", () => {
  it("ღია სიაში ნოემბერი და დეკემბერი 2026 ჩანს, იანვარი მიმდინარეა და მომავალი არ არის", async () => {
    render();
    await click(document.querySelector("[aria-label='თვე']")!);
    const years = [...document.querySelectorAll(".month-picker-year")].map((node) => node.textContent);
    expect(years).toEqual(["2027", "2026"]);
    const options = [...document.querySelectorAll(".month-picker-option")].map((node) => node.getAttribute("data-month"));
    const jan = options.indexOf("2027-01");
    const dec = options.indexOf("2026-12");
    const nov = options.indexOf("2026-11");
    expect(jan).toBeGreaterThanOrEqual(0);
    expect(dec).toBeGreaterThan(jan);
    expect(nov).toBeGreaterThan(dec);
    expect(options.some((value) => value != null && value > "2027-01" && value.startsWith("20"))).toBe(false);
    expect(document.querySelector("[aria-current='date']")?.getAttribute("data-month")).toBe("2027-01");
    expect(document.querySelector("[aria-current='date']")?.textContent).toContain("იანვარი 2027");
    expect(document.body.textContent).toContain("ნოემბერი 2026");
    expect(document.body.textContent).toContain("დეკემბერი 2026");
    expect(document.body.textContent).not.toContain("თებერვალი 2027");
  });

  it("ნოემბერი 2026-ის არჩევა იგივე ჩათვლით საზღვრებს იძლევა, რაც დღეს", async () => {
    const onChange = render();
    await click(document.querySelector("[aria-label='თვე']")!);
    await click(document.querySelector("[data-month='2026-11']")!);
    expect(onChange).toHaveBeenCalledTimes(1);
    const picked = onChange.mock.calls[0]?.[0] as string;
    expect(picked).toBe("2026-11");
    const [from, to] = salesPeriodRange(picked);
    expect([from, to]).toEqual(["2026-11-01", "2026-11-30"]);
    expect(monthBounds(picked)).toEqual({ from, to });
    expect(salesQueryFromDays(from, to, true)).toEqual({
      from: "2026-11-01T00:00:00+04:00",
      to: "2026-11-30T23:59:59.999+04:00",
      includeActiveBooked: true,
    });
  });
});
