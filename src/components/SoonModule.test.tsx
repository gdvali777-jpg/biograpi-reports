import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SoonModule } from "./SoonModule";

describe("SoonModule", () => {
  it("ცარიელ მოდულს აჩვენებს ბარათით და არა ცარიელ შავ აბს", () => {
    for (const key of ["operations", "marketing", "finance"] as const) {
      const html = renderToStaticMarkup(<SoonModule moduleKey={key} />);
      expect(html).toContain("მალე დაემატება");
      expect(html).toContain("soon-card");
      expect(html).toContain("soon-mark");
      expect(html).not.toContain('class="lz"');
      expect(html).not.toContain("soon-lz");
    }
    expect(renderToStaticMarkup(<SoonModule moduleKey="operations" />)).toContain("ობიექტების მიმდინარეობა");
    expect(renderToStaticMarkup(<SoonModule moduleKey="marketing" />)).toContain("კამპანიების შედეგები");
    expect(renderToStaticMarkup(<SoonModule moduleKey="finance" />)).toContain("ფინანსური მაჩვენებლები");
  });
});
