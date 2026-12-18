import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  amount2, buildReport, bList, cKind, count, currentFinanceMonth, money, dealNumbersInPurpose, DEFAULT_FILTERS, exclusionReason, monthLabel, parseRows, prepare,
  type PayRow,
} from "./financePayments";
import { listDate, listDealId, listValue, paymentRow, paymentsDue, paymentsYearFilter } from "../../supabase/functions/_shared/payments";
import { REPORT_KEYS, REPORT_LABEL, REPORT_MODULE } from "./domain";

const known = new Set([86230, 84632, 88384, 93774, 25112, 78142, 77118, 34273, 34274, 5064, 4896, 28130, 91780]);
const MAX = 95266;
const nums = (s: string) => dealNumbersInPurpose(s, known, MAX).sort((a, b) => a - b);

function row(p: Partial<PayRow>): PayRow {
  return {
    id: 1, date: "2026-03-05", usd: 100, gel: 270, purpose: "", payer: "გადამხდელი", dealId: null, dealAlt: null,
    bankPaymentId: null, bank: "BOG", refund: false, outflow: 0, ...p,
  };
}

describe("deal numbers in purpose", () => {
  it("finds plain, prefixed and glued numbers", () => {
    expect(nums("ხელშეკრულება 86230")).toEqual([86230]);
    expect(nums("#86230 ბინის საფასური")).toEqual([86230]);
    expect(nums("N86230")).toEqual([86230]);
    expect(nums("ხელშ86230 ნაწილი")).toEqual([86230]);
    expect(nums("CONTRACT:#21780")).toEqual([21780]);
    expect(nums("უძრავი ქონების საფასური. INV N8130")).toEqual([8130]);
    expect(nums("ავანსი ბინები 250 და 2051")).toEqual([2051]);
  });

  it("ignores amounts, dates, years, personal numbers, IBAN, apartments and leading zeros", () => {
    expect(nums("გადარიცხვა 5000 $")).toEqual([]);
    expect(nums("2000 დოლარის ავანსი")).toEqual([]);
    expect(nums("1000 USD")).toEqual([]);
    expect(nums("18222.28$ ექვ. ლარში 1 USD = 2.59")).toEqual([]);
    expect(nums("გადახდა 12.03.2026")).toEqual([]);
    expect(nums("2026 წლის განვადება")).toEqual([]);
    expect(nums("პ/ნ 01024012345")).toEqual([]);
    expect(nums("GE29BG0000000123456789")).toEqual([]);
    expect(nums("ბინა 1149 ავანსი")).toEqual([]);
    expect(nums("0123")).toEqual([]);
    expect(nums("ROC 445566")).toEqual([]);
  });

  it("keeps deals next to comma lists, blanked amounts and glued amounts", () => {
    expect(nums("ხელშეკრულება 86230,1500აშშ")).toEqual([86230]);
    expect(nums("86230,84632")).toEqual([84632, 86230]);
    expect(nums("საფასური კოდით 86230   1500.50$ ექვ.")).toEqual([86230]);
    expect(nums("ბინის შესაძენად 86230 1500.50 დოლარი")).toEqual([86230]);
    expect(nums("ხელშ#86230.1500 დოლარი")).toEqual([86230]);
    expect(nums("ხელშ#862301500, 1500$")).toEqual([86230]);
    expect(nums("ხელშ x 86230.999.99 აშშ დოლარის")).toEqual([86230]);
    expect(nums("კურსით 2.7065")).toEqual([]);
    expect(nums("5,000 $ და 12 500.50 ლარი")).toEqual([]);
    expect(nums("123456789")).toEqual([]); // 9 digits, no known prefix
  });

  it("keeps an amount-looking number when a contract prefix leads it", () => {
    expect(nums("ხელშ. 5064 $")).toEqual([5064]);
  });

  it("splits 10 and 12 digit runs only when a half is a known deal", () => {
    expect(nums("3427334274")).toEqual([34273, 34274]);
    expect(nums("1234567890")).toEqual([]);
    expect(nums("093774025112")).toEqual([]); // leading zero
    expect(nums("093774")).toEqual([]);
  });
});

describe("classes and exclusions", () => {
  it("excludes refunds, the placeholder deal, test payers and outflow", () => {
    expect(exclusionReason(row({ refund: true }))).toBe("refund");
    expect(exclusionReason(row({ dealId: 81338 }))).toBe("placeholder");
    expect(exclusionReason(row({ payer: "test 555555555" }))).toBe("test");
    expect(exclusionReason(row({ payer: "555555555 test" }))).toBe("test");
    expect(exclusionReason(row({ payer: "ტესტერაძე გიორგი" }))).toBeNull();
    expect(exclusionReason(row({ payer: "Contest LLC" }))).toBeNull();
    expect(exclusionReason(row({ outflow: 10 }))).toBe("outflow");
    expect(exclusionReason(row({}))).toBeNull();
  });

  it("A when the purpose holds the linked deal, B when another number, C when none", () => {
    const p = prepare([
      row({ id: 1, purpose: "ხელშეკრულება 86230", dealId: 86230 }),
      row({ id: 2, purpose: "თანახმად ... 54998", dealId: 84632 }),
      row({ id: 3, purpose: "თანხის გადარიცხვა", dealId: 88384 }),
      row({ id: 4, purpose: "", dealId: 88384 }),
      row({ id: 5, purpose: "ავანსი 77118", dealId: null }),
    ]);
    const cls = Object.fromEntries(p.txs.map((t) => [t.key, t.cls]));
    expect(cls).toEqual({ "r:1": "A", "r:2": "B", "r:3": "C", "r:4": "C", "r:5": "B" });
  });

  it("groups split payments by bank_payment_id: one tx, amounts summed, A if any part's deal is written", () => {
    const p = prepare([
      row({ id: 10, bankPaymentId: "777", usd: 100, gel: 270, purpose: "ბინები 34273 და 34274", dealId: 34273 }),
      row({ id: 11, bankPaymentId: "777", usd: 50, gel: 135, purpose: "ბინები 34273 და 34274", dealId: 99999 }),
    ]);
    expect(p.txs).toHaveLength(1);
    expect(p.txs[0]).toMatchObject({ cls: "A", usd: 150, gel: 405, rows: 2 });
  });

  it("only the placeholder rows of a split payment are dropped", () => {
    const p = prepare([
      row({ id: 20, bankPaymentId: "9", usd: 100, purpose: "86230", dealId: 86230 }),
      row({ id: 21, bankPaymentId: "9", usd: 40, purpose: "86230", dealId: 81338 }),
    ]);
    expect(p.txs[0].usd).toBe(100);
    expect(p.excluded.placeholder).toMatchObject({ rows: 1, usd: 40 });
  });

  it("C kinds", () => {
    expect(cKind("")).toBe("empty");
    expect(cKind("...")).toBe("empty");
    expect(cKind("სესხის დაფარვა")).toBe("loan");
    expect(cKind("გადარიცხვა")).toBe("generic");
    expect(cKind("თანხის გადარიცხვა.")).toBe("generic");
    expect(cKind("SHAY KADOSH PAYMENT /RFB/")).toBe("system");
    expect(cKind("/BNF/ref 99")).toBe("system");
    expect(cKind("Payment for my flat")).toBe("other_text");
    expect(cKind("12345")).toBe("other_text");
    expect(cKind("ბინის საფასური")).toBe("other_text");
  });
});

describe("report", () => {
  const rows = [
    row({ id: 1, date: "2026-01-10", usd: 100, purpose: "86230", dealId: 86230, bank: "BOG", payer: "ა" }),
    row({ id: 2, date: "2026-01-12", usd: 300, purpose: "ბინის საფასური", dealId: 86230, bank: "TBC", payer: "ბ" }),
    row({ id: 3, date: "2026-02-03", usd: 50, purpose: "", bank: null, payer: "ბ" }),
    row({ id: 4, date: "2026-02-13", usd: 70, purpose: "55772", dealId: 88384, bank: "BOG", payer: "გ" }),
  ];
  const p = prepare(rows);

  it("totals, months, banks, composition, payers and B list", () => {
    const r = buildReport(p, DEFAULT_FILTERS);
    expect(r.total).toMatchObject({ tx: 4, amount: 520, a: 1, b: 1, c: 2, cAmount: 350 });
    expect(r.months.map((m) => [m.month, m.bucket.tx])).toEqual([[1, 2], [2, 2]]);
    expect(r.months[1].label).toBe("თებერვალი (1–13.02)");
    expect(r.banks.map((b) => b.bank)).toEqual(["BOG", "TBC", "unknown"]);
    expect(r.composition.map((x) => x.kind)).toEqual(["other_text", "empty"]);
    expect(r.topPayers[0]).toMatchObject({ payer: "ბ", tx: 2, amount: 350 });
    expect(r.b.map((t) => t.key)).toEqual(["r:4"]);
  });

  it("bank filter narrows everything but the bank table; months filter applies to all", () => {
    const r = buildReport(p, { ...DEFAULT_FILTERS, bank: "BOG", from: 1, to: 1 });
    expect(r.total.tx).toBe(1);
    expect(r.banks.map((b) => [b.bank, b.bucket.tx])).toEqual([["BOG", 1], ["TBC", 1]]);
  });

  it("GEL currency uses the GEL column", () => {
    expect(buildReport(p, { ...DEFAULT_FILTERS, currency: "gel" }).total.amount).toBe(270 * 4);
  });

  it("B list search and sort", () => {
    const r = buildReport(p, DEFAULT_FILTERS);
    expect(bList(r.b, "usd", "amount", "5577")).toHaveLength(1);
    expect(bList(r.b, "usd", "date", "zzz")).toHaveLength(0);
  });

  it("month label is plain for a full month and for other years", () => {
    expect(monthLabel(1, "2026-01-31")).toBe("იანვარი");
    expect(monthLabel(12, "2026-12-13")).toBe("დეკემბერი (1–13.12)");
    expect(monthLabel(12, null)).toBe("დეკემბერი");
  });

  it("parses the compact RPC rows", () => {
    const [r] = parseRows([[5, "2026-03-01", "10.5", 28, null, " X ", 86230, null, "", "tbc", true, null]]);
    expect(r).toMatchObject({ id: 5, usd: 10.5, gel: 28, purpose: "", payer: "X", dealId: 86230, bankPaymentId: null, bank: "TBC", refund: true, outflow: 0 });
  });
});

describe("bitrix list 19 mapping", () => {
  const enums = { PROPERTY_514: { "175": "Yes", "176": "No" }, PROPERTY_540: { "184": "ავტომატური", "185": "ხელით" } };

  it("maps list values and never reads personal number or date of birth", () => {
    const r = paymentRow({
      ID: "140058",
      PROPERTY_133: { a: "02/01/2026" },
      PROPERTY_143: { b: "373000|USD" },
      PROPERTY_161: { c: "4624.72" },
      PROPERTY_140: { d: "72067" },
      PROPERTY_313: { e: "140056" },
      PROPERTY_460: { f: "bog" },
      PROPERTY_459: { g: "matiani" },
      PROPERTY_514: { h: "175" },
      PROPERTY_540: { i: "185" },
      PROPERTY_212: { j: "ბერძენიშვილი დავით" },
      PROPERTY_214: { k: "01024012345" },
      PROPERTY_213: { l: "01/01/1990" },
      PROPERTY_137: { m: "ბინის საფასური" },
    }, enums, "2026-12-18T00:00:00Z");
    expect(r).toMatchObject({
      id: 140058, pay_date: "2026-01-02", amount_usd: 373000, amount_gel: 4624.72, deal_id: 72067, bank_payment_id: "140056",
      bank_type: "BOG", project: "MATIANI", is_refund: true, entry_source: "ხელით", payer: "ბერძენიშვილი დავით", purpose: "ბინის საფასური",
    });
    expect(JSON.stringify(r)).not.toContain("01024012345");
    expect(JSON.stringify(r)).not.toContain("1990");
  });

  it("helpers", () => {
    expect(listValue({ x: "", y: " v " })).toBe("v");
    expect(listValue(null)).toBeNull();
    expect(listDate({ a: "13.12.2026" })).toBe("2026-12-13");
    expect(listDealId({ a: "D_94670" })).toBe(94670);
    expect(listDealId({ a: "" })).toBeNull();
    expect(paymentsYearFilter(2026)).toEqual({ ">=PROPERTY_133": "01/01/2026", "<=PROPERTY_133": "31/12/2026" });
    expect(paymentsDue(null)).toBe(true);
    expect(paymentsDue(new Date(Date.now() - 3600_000).toISOString())).toBe(false);
    expect(paymentsDue(new Date(Date.now() - 21 * 3600_000).toISOString())).toBe(true);
  });
});

describe("access and migration", () => {
  it("report key lives in the finance module", () => {
    expect(REPORT_KEYS).toContain("finance_payments");
    expect(REPORT_MODULE.finance_payments).toBe("finance");
    expect(REPORT_LABEL.finance_payments).toBeTruthy();
  });

  it("migration gates the RPC, stores no personal number and enables the module", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261218160000_finance_payments_2026.sql", import.meta.url), "utf8");
    const body = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(body).toContain("(select public.has_module('finance')) and (select public.has_report('finance_payments'))");
    expect(body).toContain("public.project_allowed(p.project)");
    expect(body).toContain("case when v_pii then p.payer when p.payer ~* '^test\\y' then 'test' end");
    expect(body).toContain("revoke all on table public.bx_payments from anon, authenticated;");
    expect(body).toContain("revoke all on function public.finance_payments_report(integer) from public, anon;");
    expect(body).not.toMatch(/personal|birth|პირადი/i);
    expect(body).toMatch(/update public\.modules\s+set enabled = true\s+where key = 'finance'/);
    const fix = readFileSync(new URL("../../supabase/migrations/20261218170000_finance_test_payer.sql", import.meta.url), "utf8");
    expect(fix).toContain("v_new constant text := $q$when p.payer ~* '(^|\\s)test(\\s|$)' then 'test'$q$;");
    expect(fix).toContain("not found exactly once");
    const rb = readFileSync(new URL("../../supabase/rollback/20261218160000_rollback.sql", import.meta.url), "utf8");
    expect(rb).toContain("drop table if exists public.bx_payments;");
    expect(rb).toContain("drop function if exists public.finance_payments_report(integer);");
  });
});

describe("ფორმატი და ნაგულისხმევი თვე", () => {
  it("thousands with commas, 2 decimals for amounts", () => {
    expect(count(12372)).toBe("12,372");
    expect(count(0)).toBe("0");
    expect(amount2(66893385.856)).toBe("66,893,385.86");
    expect(money(18114446.93, "usd")).toBe("18,114,446.93 $");
    expect(money(1500, "gel")).toBe("1,500.00 ₾");
    expect(money(-2500.5, "usd")).toBe("-2,500.50 $");
  });

  it("current month in Tbilisi time, clamped to the report year", () => {
    expect(currentFinanceMonth(new Date("2026-12-18T15:00:00Z"))).toBe(12);
    expect(currentFinanceMonth(new Date("2026-03-31T21:30:00Z"))).toBe(4); // already 1 April in Tbilisi
    expect(currentFinanceMonth(new Date("2027-02-01T10:00:00Z"))).toBe(12);
    expect(currentFinanceMonth(new Date("2025-11-01T10:00:00Z"))).toBe(1);
  });
});
