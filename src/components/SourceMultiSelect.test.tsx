// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNSPECIFIED_SOURCE } from "../lib/sourceFilter";
import { SourceMultiSelect } from "./SourceMultiSelect";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS = [
  { key: UNSPECIFIED_SOURCE, count: 4 },
  { key: "ზარი", count: 2 },
  { key: "Facebook Lead", count: 3 },
];

function installMatchMedia(narrow: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: narrow && query.includes("860"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render(value: string[] = []) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const onChange = vi.fn();
  act(() => {
    root!.render(createElement(SourceMultiSelect, { options: OPTIONS, value, onChange }));
  });
  return onChange;
}

function trigger() {
  return document.querySelector(".source-trigger") as HTMLButtonElement;
}

function row(label: string) {
  return [...document.querySelectorAll(".source-option")].find((el) => el.textContent?.includes(label)) as HTMLLabelElement;
}

async function click(el: Element) {
  await act(async () => { (el as HTMLElement).click(); });
}

beforeEach(() => { installMatchMedia(false); });

afterEach(() => {
  act(() => { root?.unmount(); });
  host?.remove();
  root = null;
  host = null;
  document.body.replaceChildren();
});

describe("წყაროს ტრიგერი", () => {
  it("ცარიელ არჩევანზე აჩვენებს ყველას და ისარს", () => {
    render([]);
    expect(trigger().querySelector(".source-trigger-text")?.textContent).toBe("წყარო: ყველა");
    expect(trigger().querySelector(".source-caret")?.textContent).toBe("⌄");
    expect(document.querySelector(".source-clear")).toBeNull();
    expect(document.querySelector(".source-badge")).toBeNull();
  });

  it("ერთ არჩეულ წყაროს სახელით და სწრაფი გასუფთავებით აჩვენებს", async () => {
    const onChange = render(["ზარი"]);
    expect(trigger().querySelector(".source-trigger-text")?.textContent).toBe("წყარო: ზარი");
    expect(document.querySelector(".source-badge")).toBeNull();
    await click(document.querySelector(".source-clear")!);
    expect(onChange).toHaveBeenCalledWith([]);
    expect(document.querySelector(".source-popover")).toBeNull();
  });

  it("ორ და მეტ არჩეულზე ტერაკოტის ბეჯს აჩვენებს", () => {
    render(["ზარი", "Facebook Lead"]);
    expect(trigger().querySelector(".source-trigger-text")?.textContent).toBe("წყარო");
    expect(trigger().querySelector(".source-badge")?.textContent).toBe("2");
    expect(trigger().getAttribute("aria-label")).toBe("წყარო, 2 არჩეული");
    expect(document.querySelector(".source-clear")).not.toBeNull();
  });
});

describe("დრაფტი დადასტურებამდე არ ცვლის ფილტრს", () => {
  it("ჩექბოქსი, გაუქმება, Escape და გარე წკაპი არჩევანს არ წერს", async () => {
    const onChange = render([]);
    await click(trigger());
    expect(document.querySelector(".source-popover")).not.toBeNull();
    expect(document.querySelector(".source-sheet")).toBeNull();

    await click(row("ზარი").querySelector("input")!);
    expect(onChange).not.toHaveBeenCalled();
    expect((row("ზარი").querySelector("input") as HTMLInputElement).checked).toBe(true);

    await click(document.querySelector(".source-cancel")!);
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector(".source-popover")).toBeNull();

    await click(trigger());
    expect((row("ზარი").querySelector("input") as HTMLInputElement).checked).toBe(false);
    await click(row("Facebook Lead").querySelector("input")!);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onChange).not.toHaveBeenCalled();

    await click(trigger());
    await click(row("ზარი").querySelector("input")!);
    await act(async () => { document.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector(".source-popover")).toBeNull();
  });

  it("გამოყენება მხოლოდ დადასტურებულ წყაროებს წერს", async () => {
    const onChange = render([]);
    await click(trigger());
    await click(row("ზარი").querySelector("input")!);
    await click(row("Facebook Lead").querySelector("input")!);
    expect(document.querySelector(".source-apply")?.textContent).toBe("გამოყენება (2)");
    await click(document.querySelector(".source-apply")!);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(["ზარი", "Facebook Lead"]);
  });

  it("ყველა და გასუფთავება დრაფტში რჩება და დადასტურებისას ცარიელ არჩევანს წერს", async () => {
    const onChange = render(["ზარი"]);
    await click(trigger());
    await click([...document.querySelectorAll(".source-action")].find((el) => el.textContent === "ყველა")!);
    expect(document.querySelector(".source-apply")?.textContent).toBe("გამოყენება — ყველა");
    expect(onChange).not.toHaveBeenCalled();
    await click(document.querySelector(".source-apply")!);
    expect(onChange).toHaveBeenCalledWith([]);

    onChange.mockClear();
    await click(trigger());
    await click([...document.querySelectorAll(".source-action")].find((el) => el.textContent === "გასუფთავება ×")!);
    expect(document.querySelector(".source-apply")?.textContent).toBe("გამოყენება — ყველა");
    await click(document.querySelector(".source-cancel")!);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ძებნა სიას ფილტრავს და ცარიელ წყაროს ბოლოში ტოვებს", async () => {
    render([]);
    await click(trigger());
    const labels = [...document.querySelectorAll(".source-option-label")].map((el) => el.textContent);
    expect(labels[labels.length - 1]).toBe(UNSPECIFIED_SOURCE);
    expect(document.querySelector(".source-divider")).not.toBeNull();
    expect(row(UNSPECIFIED_SOURCE).textContent).toContain("4");

    const input = document.querySelector(".source-search") as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "face");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const visible = [...document.querySelectorAll(".source-option-label")].map((el) => el.textContent);
    expect(visible).toEqual(["Facebook Lead"]);
    expect(document.querySelector(".source-divider")).toBeNull();
  });
});

describe("მობილური ფურცელი", () => {
  beforeEach(() => { installMatchMedia(true); });

  it("ქვედა ფურცელს ხსნის და დახურვა დრაფტს არ იყენებს", async () => {
    const onChange = render([]);
    await click(trigger());
    expect(document.querySelector(".source-sheet")).not.toBeNull();
    expect(document.querySelector(".source-popover")).toBeNull();
    expect(document.querySelector(".source-title-row h2")?.textContent).toBe("წყაროს არჩევა");
    expect(document.querySelector(".source-backdrop")).not.toBeNull();
    await click(row("ზარი").querySelector("input")!);
    await click(document.querySelector(".source-close")!);
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector(".source-sheet")).toBeNull();
  });
});

