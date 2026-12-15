import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const cdCss = css.slice(css.indexOf("RP-42 კონტაქტის გარიგებები"), css.indexOf("/* ---------------- /RP-42"));
const mobile = cdCss.slice(cdCss.indexOf("@media (max-width: 860px)"));

describe("კონტაქტის გარიგებები — სტილები", () => {
  it("860px-მდე ბარათები, ფილტრები ღილაკის უკან, KPI 2+1", () => {
    expect(cdCss.length).toBeGreaterThan(500);
    expect(css.indexOf("/* ---------------- /RP-42")).toBeGreaterThan(css.indexOf("RP-42 კონტაქტის გარიგებები"));
    const desktop = cdCss.slice(0, cdCss.indexOf("@media (max-width: 860px)"));
    expect(desktop).toContain(".cd-filter-btn { display: none; }");
    expect(mobile).toContain(".cd-desktop { display: none; }");
    expect(mobile).toContain(".cd-mobile { display: grid;");
    expect(mobile).toContain(".cd-filters { display: none; }");
    expect(mobile).toContain(".cd-filters.open");
    expect(mobile).toContain(".cd-filter-btn { display: inline-flex; min-height: 44px; }");
    expect(mobile).toContain(".cd-kpis { grid-template-columns: repeat(2, minmax(0, 1fr));");
    expect(mobile).toContain(".cd-kpis > .cd-kpi-flag { grid-column: 1 / -1; }");
  });

  it("სამიზნეები ≥44px", () => {
    expect(cdCss).toMatch(/\.cd-card-head \{[^}]*min-height: 44px/);
    expect(cdCss).toMatch(/\.cd-bitrix\.mobile \{[^}]*min-height: 44px/);
    expect(mobile).toMatch(/\.cd-chip \{[^}]*min-height: 44px/);
  });

  it("დროშა ქარვისფერია (--warn), წითელი არა; ფაილი/შრიფტი არ იტვირთება", () => {
    expect(cdCss).toMatch(/\.cd-flag \{[^}]*var\(--warn\)/);
    expect(cdCss).not.toMatch(/--crit|--bl-red|#b63a32/);
    expect(cdCss).not.toMatch(/@font-face|url\(/);
  });
});
