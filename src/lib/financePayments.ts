// ფინანსები → „ჩარიცხვები 2026: დილი დანიშნულებაში“.
// მონაცემი: RPC finance_payments_report(p_year) — Bitrix-ის სია 19 „ჩარიცხვები“ (bx_payments).
// კლასები მხოლოდ საბანკო ამონაწერის დანიშნულების ტექსტით:
//   A — დანიშნულებაში წერია CRM-ში გატარებული დილის ნომერი (გაყოფილ ჩარიცხვაში საკმარისია ერთ-ერთი).
//   B — დანიშნულებაში დილისმაგვარი ნომერი წერია, მაგრამ გატარებულისგან განსხვავდება (ან დილი არ არის გატარებული).
//   C — დილის ნომერი არ წერია (ცარიელი დანიშნულებაც C-ა).
// ყველა წესი აქ არის, ბრაუზერში — წესის ცვლილება ხელახალ სინქრონიზაციას არ საჭიროებს.

export const FINANCE_YEAR = 2026;
export const FINANCE_REPORT_KEY = "finance_payments";

/** Bitrix: დილი #81338 — „ვერ ნაპოვნი“ ჩარიცხვების სათავსო. მისი სტრიქონები გამოირიცხება. */
export const PLACEHOLDER_DEAL_ID = 81338;
/** 4-ციფრიანი რიცხვი 1000-დან ითვლება დილად (ნიმუში: „2051“, „4896“, „8130“); წლები 2019–2031 — არა. */
export const MIN_DEAL_ID = 1000;
const isYear = (x: number) => x >= 2019 && x <= 2031;

export type PayRow = {
  id: number;
  date: string; // YYYY-MM-DD
  usd: number;
  gel: number;
  purpose: string;
  payer: string;
  dealId: number | null;
  dealAlt: number | null;
  bankPaymentId: string | null;
  bank: string | null;
  refund: boolean;
  outflow: number;
};

export type FinancePayload = { year: number; synced_at: string | null; rows: unknown[][] };

const n = (v: unknown) => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};
const intOrNull = (v: unknown) => {
  const x = Number(v);
  return v === null || v === undefined || v === "" || !Number.isFinite(x) ? null : x;
};

/** RPC-ის კომპაქტური სტრიქონი [id, date, usd, gel, purpose, payer, deal, deal_alt, bank_payment_id, bank, refund, outflow]. */
export function parseRows(rows: unknown[][] | null | undefined): PayRow[] {
  return (rows ?? []).map((r) => ({
    id: n(r[0]),
    date: String(r[1] ?? ""),
    usd: n(r[2]),
    gel: n(r[3]),
    purpose: String(r[4] ?? ""),
    payer: String(r[5] ?? "").trim(),
    dealId: intOrNull(r[6]),
    dealAlt: intOrNull(r[7]),
    bankPaymentId: r[8] === null || r[8] === undefined || r[8] === "" ? null : String(r[8]),
    bank: r[9] ? String(r[9]).toUpperCase() : null,
    refund: r[10] === true,
    outflow: n(r[11]),
  }));
}

export type ExclusionReason = "refund" | "placeholder" | "test" | "outflow";

export function exclusionReason(row: PayRow): ExclusionReason | null {
  if (row.refund) return "refund";
  if (row.dealId === PLACEHOLDER_DEAL_ID || row.dealAlt === PLACEHOLDER_DEAL_ID) return "placeholder";
  // „test 555…“ ან „555… test“ — სახელი და გვარი სხვადასხვა ველშია
  if (/(^|\s)test(\s|$)/i.test(row.payer)) return "test";
  if (row.outflow > 0) return "outflow";
  return null;
}

// ------------------------------------------------------------------ deal numbers in purpose text

const DEAL_PREFIX = /(?:#|№|\bN|\bn|ხელშ[^\s\d]*|contract|agr[^\s\d]*|დილ[^\s\d]*|deal)\s*[:.#№-]?\s*$/i;
const CURRENCY_AFTER = /^\s*(?:\$|usd\b|us\s*d|აშშ|დოლ\S*|ლარ\S*|gel\b|₾|eur\b|€|ევრო)/i;

/** ტექსტიდან ის ნაწილები, სადაც რიცხვი დილი ვერ იქნება, ჰარით იცვლება (პოზიციები ინახება). */
function blankNonDeal(text: string): string {
  const blank = (m: string) => " ".repeat(m.length);
  return text
    // IBAN / ანგარიში
    .replace(/\b[A-Z]{2}\d{2}[A-Z]{2}\d{10,30}\b/gi, blank)
    .replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{12,30}\b/gi, blank)
    // თარიღები
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, blank)
    .replace(/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/g, blank)
    // თანხა ათასების გამყოფით (5,000 · 1 500.50)
    .replace(/\b\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d{1,2})?(?!\d)/g, blank)
    // კურსი (2.59, 2.7065)
    .replace(/(?<!\d)\d[.,]\d{2,4}(?!\d)/g, blank)
    // თანხა თეთრით / ცენტით (18222.28, 93774.6). „86230,86231“ და „86230,1500“ არ იშლება.
    .replace(/\d+[.,]\d{1,2}(?!\d)/g, blank)
    // სისტემური კოდები
    .replace(/(?:\bROC|\bRFB|\bPMI|document_id|doc_id|ბარათ\S*|card)\s*[:#/=-]?\s*[\w/-]*\d[\w/-]*/gi, blank)
    // ტელეფონი +995 ...
    .replace(/\+?995[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}/g, blank)
    // ბინის ნომერი („ბინა 1149“, „ბ. 12“)
    .replace(/(?:ბინა|ბინის|ბ\.)\s*(?:#|№|N)?\s*\d{1,4}(?!\d)/gi, blank)
    // საკადასტრო კოდი 01.10.12.345.678 — უკვე ათწილადებითაა გაქრობილი; 72.16.01.123 ფორმაც
    .replace(/\b\d{2}\.\d{2}\.\d{2}\.\d{2,3}(?:\.\d{2,3})*\b/g, blank);
}

/**
 * დანიშნულებაში დილისმაგვარი ნომრები.
 * დილი = 4–6 ციფრიანი რიცხვი [MIN_DEAL_ID, maxDeal], # / N / № / „ხელშ.“ / contract / agr პრეფიქსით ან ტექსტთან მიწებებული.
 * 10 ან 12 ციფრიანი რიცხვი შუაზე იყოფა, თუ ერთ-ერთი ნახევარი ცნობილი დილია.
 * არ ითვლება: 11-ციფრიანი პირადი ნომერი, ნულით დაწყებული, ვალუტასთან მიწებებული (5000 $, 2000 დოლარის) —
 * თუ წინ „ხელშ/#/N/contract“ არ უძღვის.
 */
export function dealNumbersInPurpose(purpose: string, known: ReadonlySet<number>, maxDeal: number): number[] {
  if (!purpose) return [];
  const text = blankNonDeal(purpose);
  const out = new Set<number>();
  const inRange = (x: number) => x >= MIN_DEAL_ID && x <= maxDeal && !isYear(x);
  for (const m of text.matchAll(/\d+/g)) {
    const digits = m[0];
    const at = m.index ?? 0;
    if (digits.startsWith("0")) continue;
    const before = text.slice(Math.max(0, at - 16), at);
    // ვალუტა მოწმდება ორიგინალ ტექსტში: გაქრობილი თანხის შემდეგ დარჩენილი „$“ დილს თანხად არ აქცევს.
    const after = purpose.slice(at + digits.length, at + digits.length + 12);
    const prefixed = DEAL_PREFIX.test(before);
    if (digits.length >= 4 && digits.length <= 6) {
      if (!prefixed && CURRENCY_AFTER.test(after)) continue;
      const x = Number(digits);
      if (inRange(x)) out.add(x);
    } else if (digits.length >= 7 && digits.length <= 9) {
      // თანხასთან მიწებებული დილი („ხელშ#862301500“): პირველი 5–6 ციფრი ცნობილი დილია.
      for (const len of [6, 5]) {
        const x = Number(digits.slice(0, len));
        if (known.has(x) && inRange(x)) { out.add(x); break; }
      }
    } else if (digits.length === 10 || digits.length === 12) {
      const half = digits.length / 2;
      const a = Number(digits.slice(0, half));
      const b = Number(digits.slice(half));
      if (known.has(a) || known.has(b)) {
        if (inRange(a) && !digits.slice(half).startsWith("0")) out.add(a);
        if (inRange(b) && !digits.slice(half).startsWith("0")) out.add(b);
      }
    }
  }
  return [...out];
}

// ------------------------------------------------------------------ transactions

export type PayClass = "A" | "B" | "C";
export type CKind = "loan" | "other_text" | "system" | "generic" | "empty";

export const C_KIND_LABEL: Record<CKind, string> = {
  loan: "სესხის განვადება/გაცემა",
  other_text: "სხვა ტექსტი (ნომრის გარეშე)",
  system: "საერთაშორისო/სისტემური ტექსტი",
  generic: "ზოგადი „გადარიცხვა“",
  empty: "ცარიელი / უშინაარსო",
};

export type Tx = {
  key: string;
  date: string;
  month: number; // 1..12
  bank: "BOG" | "TBC" | "unknown";
  usd: number;
  gel: number;
  purpose: string;
  payer: string;
  linked: number[];
  numbers: number[];
  cls: PayClass;
  cKind: CKind | null;
  rows: number;
};

export function cKind(purpose: string): CKind {
  const t = purpose.trim();
  // ცარიელი ან მხოლოდ სასვენი ნიშნები. მხოლოდ ციფრები — „სხვა ტექსტი“.
  if (!t || !/[\p{L}\d]/u.test(t)) return "empty";
  if (/სესხ/i.test(t)) return "loan";
  const plain = t.toLowerCase().replace(/[^\p{L}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (/^(?:პირადი |თანხის |სხვადასხვა )?(?:გადა|გადმო|ჩა)?რიცხვა(?: თანხის)?$/.test(plain) || /^(?:transfer|payment|money transfer)$/.test(plain)) return "generic";
  // ქართული ასოს გარეშე და კოდირებული (/RFB/, /BNF/) ან ძირითადად დიდი ლათინური ასოებით — საერთაშორისო/სისტემური.
  if (!/[\u10D0-\u10FF]/.test(t)) {
    const upper = (t.match(/[A-Z]/g) ?? []).length;
    const lower = (t.match(/[a-z]/g) ?? []).length;
    if (t.includes("/") || upper > lower) return "system";
  }
  return "other_text";
}

function bankOf(b: string | null): Tx["bank"] {
  return b === "BOG" || b === "TBC" ? b : "unknown";
}

export type Prepared = {
  txs: Tx[];
  excluded: Record<ExclusionReason, { rows: number; usd: number; gel: number }>;
  keptRows: number;
  totalRows: number;
  lastDate: string | null;
};

/** სტრიქონები → ტრანზაქციები (bank_payment_id, თუ ცარიელია — CRM სტრიქონის ID) და კლასები. */
export function prepare(rows: PayRow[]): Prepared {
  const excluded: Prepared["excluded"] = {
    refund: { rows: 0, usd: 0, gel: 0 }, placeholder: { rows: 0, usd: 0, gel: 0 },
    test: { rows: 0, usd: 0, gel: 0 }, outflow: { rows: 0, usd: 0, gel: 0 },
  };
  const known = new Set<number>();
  for (const r of rows) {
    if (r.dealId) known.add(r.dealId);
    if (r.dealAlt) known.add(r.dealAlt);
  }
  known.delete(PLACEHOLDER_DEAL_ID);
  const maxDeal = Math.max(MIN_DEAL_ID, ...known) + 500;

  const groups = new Map<string, PayRow[]>();
  let kept = 0;
  let lastDate: string | null = null;
  for (const r of rows) {
    if (r.date && (!lastDate || r.date > lastDate)) lastDate = r.date;
    const why = exclusionReason(r);
    if (why) {
      const e = excluded[why];
      e.rows++; e.usd += r.usd; e.gel += r.gel;
      continue;
    }
    kept++;
    const key = r.bankPaymentId ? `b:${r.bankPaymentId}` : `r:${r.id}`;
    const g = groups.get(key);
    if (g) g.push(r); else groups.set(key, [r]);
  }

  const txs: Tx[] = [];
  for (const [key, g] of groups) {
    g.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    const first = g[0];
    const purpose = g.find((r) => r.purpose.trim())?.purpose ?? "";
    const linked = [...new Set(g.flatMap((r) => [r.dealId, r.dealAlt]).filter((x): x is number => !!x))];
    const numbers = dealNumbersInPurpose(purpose, known, maxDeal);
    const cls: PayClass = numbers.some((x) => linked.includes(x)) ? "A" : numbers.length ? "B" : "C";
    txs.push({
      key,
      date: first.date,
      month: Number(first.date.slice(5, 7)) || 1,
      bank: bankOf(g.find((r) => r.bank)?.bank ?? null),
      usd: round2(g.reduce((s, r) => s + r.usd, 0)),
      gel: round2(g.reduce((s, r) => s + r.gel, 0)),
      purpose,
      payer: g.find((r) => r.payer)?.payer ?? "",
      linked,
      numbers,
      cls,
      cKind: cls === "C" ? cKind(purpose) : null,
      rows: g.length,
    });
  }
  return { txs, excluded, keptRows: kept, totalRows: rows.length, lastDate };
}

export const round2 = (x: number) => Math.round(x * 100) / 100;

// ------------------------------------------------------------------ aggregates

export type Currency = "usd" | "gel";
export type BankFilter = "all" | "BOG" | "TBC" | "unknown";
export type Filters = { currency: Currency; bank: BankFilter; from: number; to: number };

export const DEFAULT_FILTERS: Filters = { currency: "usd", bank: "all", from: 1, to: 12 };

export const MONTHS_KA = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
export const MONTHS_SHORT_KA = ["იან", "თებ", "მარ", "აპრ", "მაი", "ივნ", "ივლ", "აგვ", "სექ", "ოქტ", "ნოე", "დეკ"];

export const amountOf = (t: Tx, c: Currency) => (c === "usd" ? t.usd : t.gel);

export type Bucket = { tx: number; amount: number; a: number; b: number; c: number; cAmount: number };
const empty = (): Bucket => ({ tx: 0, amount: 0, a: 0, b: 0, c: 0, cAmount: 0 });
function add(bk: Bucket, t: Tx, c: Currency) {
  const amt = amountOf(t, c);
  bk.tx++;
  bk.amount += amt;
  if (t.cls === "A") bk.a++;
  else if (t.cls === "B") bk.b++;
  else { bk.c++; bk.cAmount += amt; }
}
export const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

/** თვის სახელი; მიმდინარე (არასრული) თვე — „დეკემბერი (1–13.12)“. */
export function monthLabel(month: number, lastDate: string | null, year = FINANCE_YEAR): string {
  const name = MONTHS_KA[month - 1];
  if (!lastDate || Number(lastDate.slice(0, 4)) !== year || Number(lastDate.slice(5, 7)) !== month) return name;
  const lastDay = Number(lastDate.slice(8, 10));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (lastDay >= daysInMonth) return name;
  return `${name} (1–${String(lastDay).padStart(2, "0")}.${String(month).padStart(2, "0")})`;
}

/** ნაგულისხმევი თვე ფილტრში (თვიდან = თვემდე): მიმდინარე თვე თბილისის დროით; წლის შემდეგ — დეკემბერი, წლამდე — იანვარი. */
export function currentFinanceMonth(now = new Date(), year = FINANCE_YEAR): number {
  const tbilisi = new Date(now.getTime() + 4 * 3600_000);
  const y = tbilisi.getUTCFullYear();
  if (y > year) return 12;
  if (y < year) return 1;
  return tbilisi.getUTCMonth() + 1;
}

/** ბოლო თვე, რომელშიც მონაცემი არსებობს (თვეების სიისა და გრაფიკის ზედა ზღვარი). */
export function lastDataMonth(p: Prepared): number {
  return p.lastDate ? Number(p.lastDate.slice(5, 7)) : 12;
}

export function inFilter(t: Tx, f: Filters, ignoreBank = false): boolean {
  if (t.month < f.from || t.month > f.to) return false;
  return ignoreBank || f.bank === "all" || t.bank === f.bank;
}

export type Report = {
  total: Bucket;
  months: { month: number; label: string; bucket: Bucket }[];
  banks: { bank: Tx["bank"]; label: string; bucket: Bucket }[];
  composition: { kind: CKind; label: string; tx: number; amount: number }[];
  topPayers: { payer: string; tx: number; amount: number }[];
  b: Tx[];
  bAmount: number;
};

export const BANK_LABEL: Record<Tx["bank"], string> = { BOG: "BOG", TBC: "TBC", unknown: "არ არის მითითებული" };

export function buildReport(p: Prepared, f: Filters): Report {
  const c = f.currency;
  const sel = p.txs.filter((t) => inFilter(t, f));
  const total = empty();
  const byMonth = new Map<number, Bucket>();
  const comp = new Map<CKind, { tx: number; amount: number }>();
  const payers = new Map<string, { payer: string; tx: number; amount: number }>();
  const b: Tx[] = [];
  let bAmount = 0;
  for (const t of sel) {
    add(total, t, c);
    const m = byMonth.get(t.month) ?? empty();
    add(m, t, c);
    byMonth.set(t.month, m);
    if (t.cls === "C" && t.cKind) {
      const k = comp.get(t.cKind) ?? { tx: 0, amount: 0 };
      k.tx++; k.amount += amountOf(t, c);
      comp.set(t.cKind, k);
      const name = t.payer || "—";
      const pk = name.toLowerCase().replace(/\s+/g, " ").trim();
      const pr = payers.get(pk) ?? { payer: name, tx: 0, amount: 0 };
      pr.tx++; pr.amount += amountOf(t, c);
      payers.set(pk, pr);
    }
    if (t.cls === "B") { b.push(t); bAmount += amountOf(t, c); }
  }
  const last = lastDataMonth(p);
  const months: Report["months"] = [];
  for (let m = f.from; m <= Math.min(f.to, last); m++) months.push({ month: m, label: monthLabel(m, p.lastDate), bucket: byMonth.get(m) ?? empty() });

  const bankBuckets = new Map<Tx["bank"], Bucket>();
  for (const t of p.txs) {
    if (!inFilter(t, f, true)) continue;
    const bk = bankBuckets.get(t.bank) ?? empty();
    add(bk, t, c);
    bankBuckets.set(t.bank, bk);
  }
  const banks = (["BOG", "TBC", "unknown"] as const)
    .filter((k) => bankBuckets.has(k))
    .map((k) => ({ bank: k, label: BANK_LABEL[k], bucket: bankBuckets.get(k)! }));

  const composition = [...comp.entries()]
    .map(([kind, v]) => ({ kind, label: C_KIND_LABEL[kind], tx: v.tx, amount: round2(v.amount) }))
    .sort((x, y) => y.amount - x.amount);
  const topPayers = [...payers.values()]
    .map((x) => ({ ...x, amount: round2(x.amount) }))
    .sort((x, y) => y.amount - x.amount)
    .slice(0, 40);
  b.sort((x, y) => amountOf(y, c) - amountOf(x, c));
  return { total, months, banks, composition, topPayers, b, bAmount: round2(bAmount) };
}

export type BSort = "amount" | "date" | "payer";

/** B სია: ძებნა (გადამხდელი, ტექსტი ან ნომერი) და დალაგება. */
export function bList(b: Tx[], c: Currency, sort: BSort, query: string): Tx[] {
  const q = query.trim().toLowerCase();
  const list = q
    ? b.filter((t) => t.payer.toLowerCase().includes(q) || t.purpose.toLowerCase().includes(q) || t.numbers.some((x) => String(x).includes(q)) || t.linked.some((x) => String(x).includes(q)))
    : [...b];
  if (sort === "date") list.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : amountOf(y, c) - amountOf(x, c)));
  else if (sort === "payer") list.sort((x, y) => x.payer.localeCompare(y.payer, "ka") || amountOf(y, c) - amountOf(x, c));
  else list.sort((x, y) => amountOf(y, c) - amountOf(x, c));
  return list;
}

const INT_FMT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const DEC2_FMT = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** რაოდენობა, ათასები მძიმით: 12,372 (GD 18.12.2026). დილის ნომერი ID-ა და ამით არ ფორმატდება. */
export const count = (x: number) => INT_FMT.format(Math.round(x));
/** თანხა 2 ათწილადით, ათასები მძიმით: 66,893,385.86 */
export const amount2 = (x: number) => DEC2_FMT.format(round2(x));
export function money(x: number, c: Currency): string {
  return `${amount2(x)} ${c === "usd" ? "$" : "₾"}`;
}
export const pctText = (x: number) => `${x.toFixed(2)}%`;

/** /DD.MM.YYYY/ */
export function dateKa(iso: string): string {
  return iso && iso.length >= 10 ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso;
}

/** სადემონსტრაციო რეჟიმი: გამოგონილი ჩარიცხვები (არც ერთი რეალური სახელი ან ნომერი). */
export function demoFinancePayload(year = FINANCE_YEAR): FinancePayload {
  const rows: unknown[][] = [];
  const purposes = ["ხელშეკრულება {d}", "ბინის საფასური #{d}", "უძრავი ქონების საფასური {o}", "თანხის გადარიცხვა", "", "სესხის დაფარვა", "PAYMENT FOR APARTMENT", "ბინის ღირებულება"];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const month = 1 + Math.floor(rnd() * 12);
    const dayN = 1 + Math.floor(rnd() * 27);
    const deal = 40000 + Math.floor(rnd() * 50000);
    const tpl = purposes[Math.floor(rnd() * purposes.length)];
    const purpose = tpl.replace("{d}", String(deal)).replace("{o}", String(deal + 7));
    const usd = Math.round(rnd() * 60000 * 100) / 100;
    rows.push([i + 1, `${year}-${String(month).padStart(2, "0")}-${String(dayN).padStart(2, "0")}`, usd, Math.round(usd * 270) / 100,
      purpose, `გადამხდელი ${1 + (i % 60)}`, deal, null, String(10000 + i), rnd() < 0.85 ? "BOG" : rnd() < 0.8 ? "TBC" : null, rnd() < 0.01, null]);
  }
  return { year, synced_at: new Date().toISOString(), rows };
}
