import { describe, expect, it } from "vitest";
import {
  EMPTY_FLAGGED,
  EMPTY_PERIOD,
  FALLBACK_MARK,
  FLAG_HINT,
  NO_FILTERS,
  SUBTITLE,
  activeFilterCount,
  bitrixDealUrl,
  capNotice,
  contactDealsCsv,
  dealSourceLabel,
  contactKpis,
  contactLabel,
  fallbackNote,
  filterContacts,
  filterOptions,
  isPeriodTrigger,
  parseContactDealsReport,
  periodLastTriggerAt,
  stageDateText,
  stagePillClass,
  tbilisiDayOf,
  triggerStageNames,
  unitText,
  windowTriggerDeals,
  type ContactDeal,
  type ContactRow,
} from "./contactDeals";
import { demoContactDeals } from "./contactDealsDemo";

const deal = (p: Partial<ContactDeal> & { deal_id: number; stage_id: string }): ContactDeal => ({
  stage_name: ({ UC_C7O4PK: "გაფორმდა სხვა ბინა", "27": "სხვა ბინა დაჯავშნა.", WON: "დასრულება", NEW: "დაინტერესებული კლიენტები" } as Record<string, string>)[p.stage_id] ?? "ეტაპი",
  is_trigger: p.stage_id === "UC_C7O4PK" || p.stage_id === "27",
  project_raw: "HISNI",
  block: null,
  floor: null,
  apartment_no: null,
  price_usd: 100000,
  manager: "მენეჯერი ა",
  stage_at: "2026-11-10T10:00:00Z",
  stage_at_is_fallback: false,
  ...p,
});

const contact = (id: number, deals: ContactDeal[], p: Partial<ContactRow> = {}): ContactRow => ({
  contact_id: id,
  contact_name: null,
  deal_count: deals.length,
  trigger_stages: [...new Set(deals.filter((d) => d.is_trigger).map((d) => d.stage_id))],
  has_contracted: false,
  flagged: false,
  last_trigger_at: deals.find((d) => d.is_trigger)?.stage_at ?? null,
  deals,
  ...p,
});

/** BA-ს ცხრილის რაოდენობებით აგებული სინთეზური სია (RPC ითვლის, UI მხოლოდ ასახავს). */
function fixture(total: number, contracted: number, flagged: number): ContactRow[] {
  return Array.from({ length: total }, (_, i) => contact(1000 + i, [deal({ deal_id: 5000 + i, stage_id: i < contracted ? "27" : "UC_C7O4PK" })], {
    has_contracted: i < contracted,
    flagged: i >= contracted && i < contracted + flagged,
  }));
}

describe("contactDeals — ტექსტები", () => {
  it("ფიქსირებული ქართული ტექსტები", () => {
    expect(SUBTITLE).toBe("თვე — ტრიგერ-ეტაპზე გადასვლის თარიღით");
    expect(FLAG_HINT).toBe("აქვს „გაფორმდა სხვა ბინა“, ხელშეკრულება ვერ მოიძებნა");
    expect(EMPTY_PERIOD).toBe("ამ პერიოდში ტრიგერ-კონტაქტი არ არის");
    expect(EMPTY_FLAGGED).toBe("შესამოწმებელი კონტაქტი არ არის");
    expect(FALLBACK_MARK).toBe("(შექმნის თარიღი)");
  });

  it("PII-ს გარეშე ზუსტად „კონტაქტი #ID“, სახელი არასდროს", () => {
    expect(contactLabel({ contact_id: 12345, contact_name: "სახელი გვარი" }, false)).toBe("კონტაქტი #12345");
    expect(contactLabel({ contact_id: 12345, contact_name: null }, true)).toBe("კონტაქტი #12345");
    expect(contactLabel({ contact_id: 12345, contact_name: "სახელი გვარი" }, true)).toBe("სახელი გვარი");
  });
});

describe("parseContactDealsReport", () => {
  const raw = {
    meta: { can_view_pii: false, from: "2026-11-01", to: "2026-11-30", basis: "stage_entered_at", total_contacts: 1, truncated: false, cap: 3000, trigger_stage_ids: ["UC_C7O4PK", "27"], fallback_trigger_deals: 1, generated_at: "2026-12-15T06:00:00Z" },
    contacts: [{
      contact_id: 75145, contact_name: "არ უნდა ჩანდეს", phone: "+995", deal_count: 2, trigger_stages: ["UC_C7O4PK"], has_contracted: false, flagged: true, last_trigger_at: "2026-11-20T08:00:00Z",
      deals: [
        { deal_id: 93900, stage_id: "UC_C7O4PK", stage_name: "გაფორმდა სხვა ბინა", is_trigger: true, project_raw: "HISNI", block: null, floor: "5", apartment_no: "", price_usd: "120000", manager: "მ", stage_at: "2026-11-01T08:00:00Z", stage_at_is_fallback: true, title: "x" },
        { deal_id: 93910, stage_id: "UC_C7O4PK", stage_name: "გაფორმდა სხვა ბინა", is_trigger: true, project_raw: null, block: "A", floor: null, apartment_no: "12", price_usd: null, manager: null, stage_at: "2026-11-20T08:00:00Z", stage_at_is_fallback: false },
      ],
    }],
  };

  it("სახელი null, თუ სერვერი PII-ს არ ადასტურებს; უცნობი ველები იყრება", () => {
    const rep = parseContactDealsReport(raw);
    expect(rep.meta.can_view_pii).toBe(false);
    expect(rep.contacts[0].contact_name).toBeNull();
    expect(JSON.stringify(rep)).not.toContain("phone");
    expect(JSON.stringify(rep)).not.toContain("title");
    expect(JSON.stringify(rep)).not.toContain("არ უნდა ჩანდეს");
  });

  it("გარიგებები ახლიდან ძველისკენ, რიცხვები და ცარიელი სტრიქონები ნორმალიზდება", () => {
    const rep = parseContactDealsReport(raw);
    expect(rep.contacts[0].deals.map((d) => d.deal_id)).toEqual([93910, 93900]);
    expect(rep.contacts[0].deals[1].price_usd).toBe(120000);
    expect(rep.contacts[0].deals[1].apartment_no).toBeNull();
  });

  it("PII-ით სახელი რჩება; ცარიელი პასუხი უსაფრთხოა", () => {
    const rep = parseContactDealsReport({ ...raw, meta: { ...raw.meta, can_view_pii: true } });
    expect(rep.contacts[0].contact_name).toBe("არ უნდა ჩანდეს");
    const empty = parseContactDealsReport(null);
    expect(empty.contacts).toEqual([]);
    expect(empty.meta.trigger_stage_ids).toEqual(["UC_C7O4PK", "27"]);
    expect(empty.meta.cap).toBe(3000);
  });
});

describe("KPI = BA-ს ცხრილი", () => {
  it.each([
    ["მთელი პერიოდი", 383, 232, 42],
    ["ნოემბერი 2026", 52, 41, 6],
    ["დეკემბერი 1–14", 18, 14, 2],
  ])("%s: %i / %i / %i", (_, total, contracted, flagged) => {
    const k = contactKpis(fixture(total, contracted, flagged));
    expect(k.contacts).toBe(total);
    expect(k.contracted).toBe(contracted);
    expect(k.flagged).toBe(flagged);
    expect(k.contractedPct).toBeCloseTo(contracted / total, 10);
    expect(k.flaggedPct).toBeCloseTo(flagged / total, 10);
  });

  it("ცარიელ სიაზე პროცენტი არ იგონება", () => {
    expect(contactKpis([])).toEqual({ contacts: 0, contracted: 0, contractedPct: null, flagged: 0, flaggedPct: null });
  });
});

describe("ფილტრები", () => {
  const a = contact(1, [deal({ deal_id: 11, stage_id: "UC_C7O4PK", project_raw: "HISNI", manager: "ა" }), deal({ deal_id: 12, stage_id: "WON", project_raw: "SAKENI", manager: "ბ", is_trigger: false })], { flagged: false, has_contracted: true });
  const b = contact(2, [deal({ deal_id: 21, stage_id: "27", project_raw: "Sakeni-real estate", manager: "ბ" })], { flagged: false });
  const c = contact(3, [deal({ deal_id: 31, stage_id: "UC_C7O4PK", project_raw: null, manager: "გ" })], { flagged: true });
  const all = [a, b, c];

  it("ეტაპის ფილტრი მხოლოდ ტრიგერ-ეტაპზე მოქმედებს", () => {
    expect(filterContacts(all, { ...NO_FILTERS, stage: "UC_C7O4PK" }).map((x) => x.contact_id)).toEqual([1, 3]);
    expect(filterContacts(all, { ...NO_FILTERS, stage: "27" }).map((x) => x.contact_id)).toEqual([2]);
    // WON არატრიგერულია — ფილტრში მას ვერ ავირჩევთ და კონტაქტს ვერ „დაიჭერს“.
    expect(filterContacts(all, { ...NO_FILTERS, stage: "WON" })).toEqual([]);
  });

  it("პროექტი / მენეჯერი ტრიგერ-გარიგებაზე, ნორმალიზებული სახელით", () => {
    expect(filterContacts(all, { ...NO_FILTERS, project: "SAKENI" }).map((x) => x.contact_id)).toEqual([2]);
    expect(filterContacts(all, { ...NO_FILTERS, project: "(არ არის მითითებული)" }).map((x) => x.contact_id)).toEqual([3]);
    expect(filterContacts(all, { ...NO_FILTERS, manager: "ბ" }).map((x) => x.contact_id)).toEqual([2]);
  });

  it("მხოლოდ შესამოწმებელი; applyFlag=false KPI-სთვის", () => {
    const f = { ...NO_FILTERS, flaggedOnly: true };
    expect(filterContacts(all, f).map((x) => x.contact_id)).toEqual([3]);
    expect(filterContacts(all, f, { applyFlag: false })).toHaveLength(3);

    // იგივე შედგენა, რაც ContactDeals.tsx: KPI = contactKpis(filterContacts(..., applyFlag: false)).
    const kpis = (filters: typeof NO_FILTERS, opts: { from?: string; to?: string } = {}) =>
      contactKpis(filterContacts(all, filters, { ...opts, applyFlag: false }));
    const open = kpis(NO_FILTERS);
    expect(kpis(f)).toEqual(open);
    expect(open).toMatchObject({ contacts: 3, contracted: 1, flagged: 1 });
    expect(kpis({ ...f, project: "HISNI" })).toMatchObject({ contacts: 1, contracted: 1, flagged: 0 });
    expect(kpis({ ...NO_FILTERS, manager: "ბ" }).contacts).toBe(1);
    expect(kpis({ ...NO_FILTERS, stage: "27" }).contacts).toBe(1);

    const dated = contact(9, [
      deal({ deal_id: 91, stage_id: "27", stage_at: "2026-11-30T21:00:00Z", manager: "დეკ", project_raw: "HISNI" }),
      deal({ deal_id: 92, stage_id: "UC_C7O4PK", stage_at: "2026-10-01T10:00:00Z", manager: "ოქტ", project_raw: "SAKENI" }),
    ], { has_contracted: true, flagged: true });
    const dec = { from: "2026-12-01", to: "2026-12-31", applyFlag: false as const };
    const decKpis = (filters: typeof NO_FILTERS) => contactKpis(filterContacts([dated], filters, dec));
    expect(decKpis({ ...NO_FILTERS, flaggedOnly: true })).toMatchObject({ contacts: 1, contracted: 1, flagged: 1 });
    expect(decKpis({ ...NO_FILTERS, manager: "დეკ", flaggedOnly: true }).contacts).toBe(1);
    expect(decKpis({ ...NO_FILTERS, manager: "ოქტ", flaggedOnly: true }).contacts).toBe(0);
    expect(decKpis({ ...NO_FILTERS, project: "SAKENI", flaggedOnly: true }).contacts).toBe(0);
    expect(decKpis({ ...NO_FILTERS, project: "HISNI" }).contacts).toBe(1);
  });

  it("ფილტრების რაოდენობა ღილაკისთვის", () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(activeFilterCount({ project: "HISNI", manager: "", stage: "27", flaggedOnly: true }, true)).toBe(4);
  });

  it("ვარიანტები: ეტაპის სახელი payload-იდან, კოდი არასდროს", () => {
    const o = filterOptions(all, { trigger_stage_ids: ["UC_C7O4PK", "27", "99"] });
    expect(o.stages).toEqual([{ id: "UC_C7O4PK", name: "გაფორმდა სხვა ბინა" }, { id: "27", name: "სხვა ბინა დაჯავშნა." }]);
    expect(o.projects).toEqual(["(არ არის მითითებული)", "HISNI", "SAKENI"].sort((x, y) => x.localeCompare(y, "ka")));
    expect(o.managers).not.toContain("—");
    expect(triggerStageNames(a)).toEqual(["გაფორმდა სხვა ბინა"]);
  });

  it("თვე თბილისის დღით: 30.11 21:00 UTC = 01.12 თბილისში", () => {
    expect(tbilisiDayOf("2026-11-30T21:00:00Z")).toBe("2026-12-01");
    const x = contact(9, [deal({ deal_id: 91, stage_id: "27", stage_at: "2026-11-30T21:00:00Z", manager: "დეკ" }), deal({ deal_id: 92, stage_id: "UC_C7O4PK", stage_at: "2026-10-01T10:00:00Z", manager: "ოქტ" })]);
    expect(windowTriggerDeals(x, "2026-12-01", "2026-12-31").map((d) => d.deal_id)).toEqual([91]);
    expect(filterContacts([x], { ...NO_FILTERS, manager: "ოქტ" }, { from: "2026-12-01", to: "2026-12-31" })).toEqual([]);
  });

  it("პერიოდის ტრიგერი მხოლოდ თბილისის stage_at-ით; ფანჯრის გარეთა კონტექსტია", () => {
    // ნოემბერი: ფანჯარაში ერთი C7. ოქტომბრის და დეკემბრის ტრიგერები payload-შია, მაგრამ ამ თვის ტრიგერი არ არის.
    // ყველა is_trigger-ის დაჯამება მცდარ 52/39-ს მისცემდა; ფანჯარა 43/28-ის ანალოგია — აქ 1 და 0.
    const row = contact(76001, [
      deal({ deal_id: 12, stage_id: "27", stage_at: "2026-12-05T08:00:00Z" }),
      deal({ deal_id: 11, stage_id: "UC_C7O4PK", stage_at: "2026-11-10T08:00:00Z" }),
      deal({ deal_id: 10, stage_id: "27", stage_at: "2026-10-02T08:00:00Z", stage_at_is_fallback: true }),
      deal({ deal_id: 13, stage_id: "WON", stage_at: "2026-11-20T08:00:00Z", is_trigger: false }),
      // 31.10 20:00 UTC = 1 ნოემბერი თბილისში; 30.11 20:00 UTC = 1 დეკემბერი.
      deal({ deal_id: 14, stage_id: "UC_C7O4PK", stage_at: "2026-10-31T20:00:00Z" }),
      deal({ deal_id: 15, stage_id: "27", stage_at: "2026-11-30T20:00:00Z" }),
    ], { flagged: true, last_trigger_at: "2026-12-05T08:00:00Z", deal_count: 6 });
    const from = "2026-11-01";
    const to = "2026-11-30";
    const inPeriod = row.deals.filter((d) => isPeriodTrigger(d, from, to));
    expect(inPeriod.map((d) => d.deal_id)).toEqual([11, 14]);
    expect(row.deals.filter((d) => d.is_trigger)).toHaveLength(5);
    expect(triggerStageNames(row, from, to)).toEqual(["გაფორმდა სხვა ბინა"]);
    expect(periodLastTriggerAt(row, from, to)).toBe("2026-11-10T08:00:00Z");
    expect(periodLastTriggerAt(row, from, to)).not.toBe(row.last_trigger_at);
    const csv = contactDealsCsv([row], false, {}, { from, to });
    const triggerCol = (id: number) => csv.find((r) => r[4] === id)?.[6];
    expect(triggerCol(11)).toBe("კი");
    expect(triggerCol(14)).toBe("კი");
    expect(triggerCol(12)).toBe("არა");
    expect(triggerCol(10)).toBe("არა");
    expect(triggerCol(13)).toBe("არა");
    expect(triggerCol(15)).toBe("არა");
    expect(csv.filter((r) => r[0] === 76001)).toHaveLength(6);
  });
});

describe("ჩვენება", () => {
  it("ბინის მონაცემი: ცარიელზე „—“", () => {
    expect(unitText({ block: null, floor: null, apartment_no: null })).toBe("—");
    expect(unitText({ block: "A", floor: null, apartment_no: "12" })).toBe("ბლ. A / სართ. — / № 12");
  });

  it("fallback თარიღი მონიშნულია, შენიშვნა რაოდენობით", () => {
    expect(stageDateText({ stage_at: "2023-05-10T08:00:00Z", stage_at_is_fallback: true })).toBe("10.05.2023 (შექმნის თარიღი)");
    expect(stageDateText({ stage_at: "2026-11-30T21:00:00Z", stage_at_is_fallback: false })).toBe("01.12.2026");
    expect(fallbackNote(0)).toBeNull();
    expect(fallbackNote(11)).toBe("11 გარიგებას ეტაპის ისტორია არ აქვს — ამ გარიგებებზე გამოყენებულია შექმნის თარიღი");
  });

  it("3000-იანი ზღვრის შეტყობინება მხოლოდ truncated-ზე", () => {
    expect(capNotice({ truncated: false, cap: 3000 })).toBeNull();
    expect(capNotice({ truncated: true, cap: 3000 })).toBe("ნაჩვენებია პირველი 3000 კონტაქტი — შეავიწროვეთ პერიოდი");
  });

  it("ტრიგერის პილი წითელი არ არის; Bitrix ბმული", () => {
    expect(stagePillClass("UC_C7O4PK")).toBe("g-other");
    expect(stagePillClass("27")).toBe("g-other");
    expect(stagePillClass("WON")).toBe("g-contracted");
    expect(stagePillClass("UC_CJOUU6")).toBe("g-booked");
    expect(bitrixDealUrl("https://crm.biograpi.ge/", 93900)).toBe("https://crm.biograpi.ge/crm/deal/details/93900/");
    expect(bitrixDealUrl("", 1)).toBe("https://crm.biograpi.ge/crm/deal/details/1/");
  });
});

describe("CSV", () => {
  const rows = [contact(75145, [deal({ deal_id: 93900, stage_id: "UC_C7O4PK", stage_at_is_fallback: true }), deal({ deal_id: 93910, stage_id: "WON", is_trigger: false })], { contact_name: "სახელი გვარი", flagged: true })];

  it("PII-ს გარეშე სახელი არ ჩანს; ერთი სტრიქონი = კონტაქტი × გარიგება", () => {
    const csv = contactDealsCsv(rows, false);
    expect(csv).toHaveLength(3);
    expect(csv[0][1]).toBe("კონტაქტი");
    expect(csv[1][1]).toBe("კონტაქტი #75145");
    expect(JSON.stringify(csv)).not.toContain("სახელი გვარი");
    expect(csv[0][13]).toBe("წყარო");
    expect(csv[0][14]).toBe("რა არხით გაიგო ინფორმაცია");
    expect(csv[1][16]).toBe("შექმნის თარიღი");
    expect(csv[2][16]).toBe("ეტაპის ისტორია");
    expect(csv[1][2]).toBe("კი");
  });

  it("წყარო და არხი: info_channel პირველი, შემდეგ channel; ცარიელი — „არ არის შევსებული“", () => {
    const withSrc = [contact(1, [
      deal({ deal_id: 1, stage_id: "NEW", source: "Facebook", info_channel: "ინსტაგრამი", channel: "FB" }),
      deal({ deal_id: 2, stage_id: "NEW", source: null, info_channel: null, channel: "ბანერი" }),
      deal({ deal_id: 3, stage_id: "NEW" }),
    ])];
    const csv = contactDealsCsv(withSrc, false);
    expect(csv[1].slice(13, 15)).toEqual(["Facebook", "ინსტაგრამი"]);
    expect(csv[2][14]).toBe("ბანერი");
    expect(csv[3][14]).toBe("(არ არის შევსებული)");
    expect(csv[2][13]).toBe(dealSourceLabel({ source: null }));
  });

  it("PII-ით სახელი შედის", () => {
    expect(contactDealsCsv(rows, true)[1][1]).toBe("სახელი გვარი");
  });
});

describe("სადემო მონაცემები", () => {
  it("PII-ს გარეშე სახელი null; დროშა = C7 და ხელშეკრულება არა", () => {
    const rep = parseContactDealsReport(demoContactDeals(false, null, null, Date.parse("2026-12-15T06:00:00Z")));
    expect(rep.contacts.length).toBeGreaterThan(20);
    expect(rep.contacts.every((c) => c.contact_name === null)).toBe(true);
    for (const c of rep.contacts) {
      expect(c.flagged).toBe(c.trigger_stages.includes("UC_C7O4PK") && !c.has_contracted);
    }
    expect(rep.meta.fallback_trigger_deals).toBeGreaterThan(0);
  });
});
