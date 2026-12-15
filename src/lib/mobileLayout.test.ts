/// <reference types="vite/client" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import app from "../App.tsx?raw";
import auth from "../pages/AuthPages.tsx?raw";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

function mobileBlocks(): string {
  const parts: string[] = [];
  const re = /@media\s*\(max-width:\s*860px\)[^{]*\{/g;
  for (let match = re.exec(css); match; match = re.exec(css)) {
    let index = match.index + match[0].length;
    let depth = 1;
    const start = index;
    while (index < css.length && depth > 0) {
      if (css[index] === "{") depth += 1;
      else if (css[index] === "}") depth -= 1;
      index += 1;
    }
    parts.push(css.slice(start, index - 1));
  }
  return parts.join("\n");
}

describe("მობილური 390 სტილები", () => {
  it("860px-მდე მენიუ დროუერად გადის და დესკტოპის შეკეცვა არ იშლება", () => {
    const mobile = mobileBlocks();
    expect(mobile).toContain(".nav-scrim");
    expect(mobile).toContain(".nav-backdrop");
    expect(mobile).toContain(".menu-btn");
    expect(mobile).toContain(".drawer-close");
    expect(mobile).toContain("translateX(-105%)");
    expect(css).toContain(".shell.collapsed");
    expect(css).not.toMatch(/\.soon\s+\.lz/);
  });

  it("შესვლის გვერდი 390px-ზე არ იძულებს 380px-იან ფიქსირებულ სიგანეს", () => {
    expect(auth).not.toMatch(/width:\s*380/);
    expect(css).toContain(".auth-panel");
    expect(css).toContain("minmax(0, 1fr)");
    const mobile = mobileBlocks();
    expect(mobile).toContain("box-sizing: border-box");
    expect(mobile).toContain("max-width: 100%");
    expect(mobile).toContain("min-width: 0");
    expect(mobile).toContain(".auth .input");
    expect(mobile).toContain(".auth .btn");
    expect(mobile).toContain("overflow-x: hidden");
    expect(mobile).toContain(".main .tabs");
    expect(mobile).toContain(".card:has(table)");
  });

  it("768px-ზე მარკეტინგის ბადე ერთ სვეტია და ლეგენდა ერთ ხაზზეა", () => {
    const start = css.lastIndexOf("@media (max-width: 768px)");
    expect(start).toBeGreaterThan(css.lastIndexOf("@media (max-width: 1100px)"));
    let index = css.indexOf("{", start) + 1;
    let depth = 1;
    const bodyStart = index;
    while (index < css.length && depth > 0) {
      if (css[index] === "{") depth += 1;
      else if (css[index] === "}") depth -= 1;
      index += 1;
    }
    const block = css.slice(bodyStart, index - 1);
    expect(block).toContain(".mkt-kpis, .mkt-kpis-2, .mkt-split, .mkt-speeds { grid-template-columns: minmax(0, 1fr); }");
    expect(block).toContain("white-space: nowrap");
    expect(css.slice(0, css.indexOf("@media"))).toContain("@font-face");
    expect(css).not.toContain(".woff2");
    expect(css).not.toContain("url(\"../fonts/");
    expect(css).toContain("local(\"Effra\")");
    expect(css).toContain("Noto Sans Georgian");
  });

  it("ზარის ჩანართები 860px-ის ბლოკშია და პანელი ეკრანის კიდეს არ სცდება", () => {
    const mobile = mobileBlocks();
    expect(mobile).toContain(".bell-tabs");
    expect(mobile).toContain(".bell-panel");
    expect(mobile).toContain("min(420px, calc(100vw - 24px))");
    expect(mobile).toContain("right: 0");
  });

  it("აპი მობილურ ჰედერს და დახურვას ნავიგაციაზე იყენებს", () => {
    expect(app).toContain("mobile-logo");
    expect(app).toContain("menu-btn");
    expect(app).toContain("nav-backdrop");
    expect(app).toContain("drawer-close");
    expect(app).toContain('nextNavOpen(open, "navigate")');
    expect(app).toContain("SoonModule");
    expect(app).not.toContain('className="lz"');
  });
});
