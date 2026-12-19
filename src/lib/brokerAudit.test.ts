import { describe, expect, it } from "vitest";
import {
  BROKER_FIELDS, brokerContactRow, brokerDealRow, brokerHistoryRow, brokerDue, brokerElementRow, brokerNameKey, digitsOnly, iblockOf, isTestName, parseRate, roleOf,
} from "../../supabase/functions/_shared/brokerAudit";
import { readFileSync } from "node:fs";

describe("ბროკერების აუდიტი: სინქრონიზაციის წესები", () => {
  it("პროცენტი ტექსტიდან", () => {
    expect(parseRate("Standard 3%")).toBe(0.03);
    expect(parseRate("Fixed 4,5 %")).toBe(0.045);
    expect(parseRate("Progressive")).toBeNull();
    expect(parseRate("5")).toBeNull();
    expect(parseRate("5", true)).toBe(0.05);
    expect(parseRate("0%")).toBeNull();
  });

  it("სიის ID ველის settings-იდან", () => {
    expect(iblockOf({ settings: { IBLOCK_TYPE_ID: "lists", IBLOCK_ID: "41" } })).toEqual({ IBLOCK_TYPE_ID: "lists", IBLOCK_ID: 41 });
    expect(iblockOf({ settings: { IBLOCK_ID: 7 } })).toEqual({ IBLOCK_TYPE_ID: "lists", IBLOCK_ID: 7 });
    expect(iblockOf({ settings: {} })).toBeNull();
    expect(iblockOf(undefined)).toBeNull();
  });

  it("თვისების როლი სათაურით", () => {
    expect(roleOf("ხელშეკრულების ტიპი")).toBe("contract");
    expect(roleOf("საკომისიო %")).toBe("rate");
    expect(roleOf("პირადი ნომერი")).toBe("taxid");
    expect(roleOf("საიდენტიფიკაციო კოდი")).toBe("taxid");
    expect(roleOf("საინდეტიფიკაციო ნომერი")).toBe("taxid");
    expect(roleOf("საბროკერო ხელშეკრულების ტიპი")).toBe("contract");
    expect(roleOf("გადასახელი %")).toBe("rate");
    expect(roleOf("მისამართი")).toBeNull();
  });

  it("ელემენტი: ტიპი, % და ნომერი, პერსონალური თვისებები არ ინახება", () => {
    const defs = {
      NAME: { NAME: "სახელი" },
      PROPERTY_1: { NAME: "ხელშეკრულების ტიპი", TYPE: "L", DISPLAY_VALUES_FORM: { "11": "Standard 3%" } },
      PROPERTY_2: { NAME: "პირადი ნომერი", TYPE: "S" },
      PROPERTY_3: { NAME: "ტელეფონი", TYPE: "S" },
      PROPERTY_4: { NAME: "კომენტარი", TYPE: "S" },
      PROPERTY_5: { NAME: "საკონტაქტო ნომერი", TYPE: "S" },
      PROPERTY_6: { NAME: "დღგ-ს გარეშე", TYPE: "L", DISPLAY_VALUES_FORM: { "9": "კი" } },
    };
    const el = { ID: "180027", NAME: "ტესტ ბროკერი", PROPERTY_1: { "5": "11" }, PROPERTY_2: { "6": "01 001 012 345" }, PROPERTY_3: { "7": "599123456" }, PROPERTY_4: { "8": "VIP" }, PROPERTY_5: "577000111", PROPERTY_6: "9" };
    const r = brokerElementRow(el, defs, "broker", 41, "2026-12-19T10:00:00Z");
    expect(r).toMatchObject({ id: 180027, iblock_id: 41, kind: "broker", name: "ტესტ ბროკერი", contract_type: "Standard 3%", rate: 0.03, id_tail: "2345", taxDigits: "01001012345", active: true });
    expect(r.props).toEqual({ "ხელშეკრულების ტიპი": "Standard 3%", "დღგ-ს გარეშე": "კი" });
    expect(JSON.stringify(r.props)).not.toContain("577000111");
    expect(JSON.stringify(r.props)).not.toContain("599123456");
    expect(JSON.stringify(r.props)).not.toContain("01001012345");
  });

  it("% ცალკე ველიდან უპირატესია ტიპის ტექსტზე", () => {
    const defs = { PROPERTY_1: { NAME: "ხელშეკრულების ტიპი" }, PROPERTY_2: { NAME: "საკომისიო %" } };
    const r = brokerElementRow({ ID: 5, NAME: "A", PROPERTY_1: "Standard 3%", PROPERTY_2: "4" }, defs, "company", 40, "t");
    expect(r.rate).toBe(0.04);
  });

  it("სახელის გასაღები, ტესტი, ციფრები", () => {
    expect(brokerNameKey("ცოტნე  ჯმუხაძე")).toBe(brokerNameKey("ჯმუხაძე ცოტნე"));
    expect(brokerNameKey("")).toBeNull();
    expect(isTestName("ტესტ")).toBe(true);
    expect(isTestName("Test Broker")).toBe(true);
    expect(isTestName("Protest LLC")).toBe(false);
    expect(digitsOnly("ს/კ 404-123-456")).toBe("404123456");
    expect(digitsOnly("12")).toBeNull();
  });

  it("კონტაქტის სტრიქონი", () => {
    const r = brokerContactRow({
      ID: "77", NAME: "ნინო", LAST_NAME: "ბერიძე", DATE_CREATE: "2025-01-10T12:00:00+04:00", SOURCE_ID: "UC_X", SOURCE_DESCRIPTION: " FB ",
      PHONE: [{ VALUE: "+995 599 11 22 33" }], [BROKER_FIELDS.contactBroker]: "180027",
    }, "t");
    expect(r).toMatchObject({ id: 77, name: "ნინო ბერიძე", created_at: "2025-01-10T08:00:00.000Z", source_id: "UC_X", source_desc: "FB", phone: "+995 599 11 22 33", broker_el: 180027, company_el: null });
  });

  it("დილის სტრიქონი: % და ბროკერი", () => {
    const r = brokerDealRow({ ID: "94102", CATEGORY_ID: "0", STAGE_ID: "WON", DATE_CREATE: "2026-12-02T10:00:00+04:00", OPPORTUNITY: "125000.00", CURRENCY_ID: "USD",
      ASSIGNED_BY_ID: "12", CONTACT_ID: "77", SOURCE_ID: "15", [BROKER_FIELDS.dealCompany]: "131321", [BROKER_FIELDS.dealPct]: "4,5" }, "t");
    expect(r).toMatchObject({ id: 94102, category_id: 0, amount: 125000, contact_id: 77, company_el: 131321, broker_el: null, pct: 0.045, source_id: "15" });
    expect(brokerDealRow({ ID: 1, OPPORTUNITY: "0" }, "t").amount).toBeNull();
  });

  it("კონტაქტის ისტორია: ბროკერული თუ არა", () => {
    expect(brokerHistoryRow({ ID: 5, CONTACT_ID: 77, SOURCE_ID: "UC_28GHC5" }, "t").brokered).toBe(true);
    expect(brokerHistoryRow({ ID: 6, CONTACT_ID: 77, SOURCE_ID: "1", [BROKER_FIELDS.dealBroker]: "180027" }, "t").brokered).toBe(true);
    expect(brokerHistoryRow({ ID: 7, CONTACT_ID: 77, SOURCE_ID: "UC_FB" }, "t").brokered).toBe(false);
  });

  it("დღეში ერთხელ", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(brokerDue(null, now)).toBe(true);
    expect(brokerDue("2026-12-19T02:30:00Z", now)).toBe(false);
    expect(brokerDue("2026-12-18T02:30:00Z", now)).toBe(true);
  });

  it("მიგრაცია: ცხრილები მხოლოდ service_role-ს, Bitrix-ში ჩაწერა არ არის", () => {
    const sql = readFileSync("supabase/migrations/20261219175000_broker_audit_sync.sql", "utf8");
    expect(sql).toContain("revoke all on table public.broker_elements, public.broker_contacts, public.broker_deals, public.broker_contact_deals from public, anon, authenticated");
    expect(sql).toContain("'broker-audit-cont'");
    const fn = readFileSync("supabase/functions/bitrix-sync/index.ts", "utf8");
    const part = fn.slice(fn.indexOf("ბროკერების მიკუთვნების აუდიტი"));
    expect(part).not.toMatch(/crm\.(deal|contact)\.(add|update|delete)|lists\.element\.(add|update|delete)/);
  });
});
