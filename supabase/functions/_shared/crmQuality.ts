// IT & CRM → „CRM მონაცემების ხარისხი“ (D1 ველების შევსება, R1 ველების რეპორტი და ბარათის სექციები, D3 დუბლიკატები).
// წმინდა ფუნქციები: bitrix-sync (action "quality") და ფრონტის ტესტები ერთსა და იმავე წესებს იყენებენ.
// Bitrix-ში არაფერი იწერება. ბაზაში ინახება მხოლოდ: რომელი ველია შევსებული (ველის ნომრები), შექმნის დღე,
// პასუხისმგებელი, პროექტი და დუბლიკატის ძებნისთვის ტელეფონის / ელფოსტის / პირადი ნომრის / სახელის ჰეში
// (საიდუმლო მარილით, უკან ვერ აღდგება). სახელები, ტელეფონები და პირადი ნომრები არ ინახება.

/** ID-ის დიაპაზონი ერთ list-ბრძანებაში. 50-ზე მეტი ჩანაწერი ვერ მოხვდება, ამიტომ გვერდი არასდროს იკარგება. */
export const QUALITY_ID_STEP = 50;
/** ერთ batch-ში ბრძანებები (Bitrix-ის ლიმიტი 50). */
export const QUALITY_BATCH = 25;
/** ერთ გამოძახებაში მაქსიმუმ ამდენი batch: Free გეგმაზე ფუნქციას რესურსი უწყდება (WORKER_RESOURCE_LIMIT). */
export const QUALITY_BATCHES_PER_CALL = 5;
/** ახალი სრული გადათვლა, თუ წინა დასრულდა ამაზე ადრე (სთ). */
export const QUALITY_EVERY_HOURS = 20;

export const QUALITY_PROJECTS = ["SAKENI", "MATIANI", "HISNI", "CHANTAN", "GARDANI", "MOZAIKA", "DAIRA", "BARE", "LIBRETTO"] as const;
export type QualityProject = (typeof QUALITY_PROJECTS)[number] | "MULTI" | "OTHER" | "NONE";

export const QUALITY_PROJECT_LABEL: Record<string, string> = {
  SAKENI: "საკენი", MATIANI: "მატიანი", HISNI: "ჰისნი", CHANTAN: "შანტანი", GARDANI: "გარდანი",
  MOZAIKA: "მოზაიკა", DAIRA: "დაირა", BARE: "ბარე", LIBRETTO: "ლიბრეტო",
  MULTI: "რამდენიმე პროექტი", OTHER: "სხვა", NONE: "პროექტის გარეშე",
};

/** დილზე პირადი ნომერი და კონტაქტზე პირადი ნომერი (crm.biograpi.ge, 18.12.2026-ის ველების სია). */
export const DEAL_PERSONAL_NO = "UF_CRM_1666180037458";
export const CONTACT_PERSONAL_NO = "UF_CRM_1657710938851";
/** დილის „პროექტი“ (BITRIX_FIELDS.project). „სასურველი პროექტი“ იძებნება სახელით. */
export const DEAL_PROJECT_FIELD = "UF_CRM_1695822282629";

export const isDueQuality = (doneAt: string | null | undefined, now = Date.now()): boolean => {
  if (!doneAt) return true;
  const t = Date.parse(doneAt);
  return !Number.isFinite(t) || now - t >= QUALITY_EVERY_HOURS * 3600_000;
};

const NUMERIC = new Set(["integer", "double", "money", "float", "number"]);

/**
 * შევსებულია თუ არა მნიშვნელობა. ცარიელია: null, "", [], {}; რიცხვითი ველი 0-ით (ფული "0|GEL");
 * ჩეკბოქსი (boolean) მხოლოდ მონიშნული ითვლება შევსებულად ("1" / "Y").
 */
export function isFilled(value: unknown, type: string | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.some((v) => isFilled(v, type));
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    // მულტი-ველი (PHONE/EMAIL): { VALUE: "..." }
    if ("VALUE" in o) return isFilled(o.VALUE, type);
    return Object.keys(o).length > 0;
  }
  const s = String(value).trim();
  if (!s) return false;
  const t = String(type ?? "").toLowerCase();
  if (t === "boolean" || t === "char") return s === "1" || s.toUpperCase() === "Y";
  if (NUMERIC.has(t)) {
    const n = Number(s.split("|")[0].replace(",", "."));
    return Number.isFinite(n) ? n !== 0 : true;
  }
  return true;
}

export type BxFieldDef = { type?: string; isMultiple?: boolean; title?: string; listLabel?: string; formLabel?: string; filterLabel?: string; items?: { ID: string | number; VALUE: string }[] };
export type QualityField = { entity: "D" | "C"; ord: number; code: string; label: string; type: string; custom: boolean; multiple: boolean; active: boolean };

/** Bitrix-ის ველების სია → ცხრილის სტრიქონები. ძველი ველი ინარჩუნებს რიგით ნომერს, ახალი ბოლოში ემატება. */
export function qualityFields(entity: "D" | "C", defs: Record<string, BxFieldDef>, existing: { code: string; ord: number }[]): QualityField[] {
  const ords = new Map(existing.map((x) => [x.code, x.ord]));
  let next = existing.reduce((m, x) => Math.max(m, x.ord), -1) + 1;
  const out: QualityField[] = [];
  const seen = new Set<string>();
  for (const [code, d] of Object.entries(defs ?? {})) {
    seen.add(code);
    let ord = ords.get(code);
    if (ord === undefined) ord = next++;
    const label = String(d.listLabel || d.formLabel || d.filterLabel || d.title || code).trim();
    out.push({ entity, ord, code, label, type: String(d.type ?? ""), custom: code.startsWith("UF_"), multiple: !!d.isMultiple, active: true });
  }
  // Bitrix-ში წაშლილი ველი რჩება (ნომერი არ გადაეცემა სხვას), მაგრამ რეპორტში აღარ ჩანს.
  for (const x of existing) if (!seen.has(x.code)) out.push({ entity, ord: x.ord, code: x.code, label: x.code, type: "", custom: x.code.startsWith("UF_"), multiple: false, active: false });
  return out;
}

/** შევსებული ველების რიგითი ნომრები. */
export function filledOrds(raw: Record<string, unknown>, fields: QualityField[]): number[] {
  const out: number[] = [];
  for (const f of fields) if (f.active && isFilled(raw[f.code], f.type)) out.push(f.ord);
  return out.sort((a, b) => a - b);
}

const PROJECT_FIX: Record<string, string> = { LIBRETO: "LIBRETTO", CHANTANI: "CHANTAN", "HISNI III": "HISNI", HISNI3: "HISNI" };
const PROJECT_DROP = new Set(["AFTER_HOURS", "FU1_SENT", "ALL PROJECT", "ALL PROJECTS"]);
const KA_PROJECT: [RegExp, string][] = [
  [/საკენ/, "SAKENI"], [/მატიან/, "MATIANI"], [/ჰისნ/, "HISNI"], [/შანტან/, "CHANTAN"], [/გარდან/, "GARDANI"],
  [/მოზაიკ/, "MOZAIKA"], [/დაირ/, "DAIRA"], [/ბარე/, "BARE"], [/ლიბრეტ/, "LIBRETTO"],
];

/** ერთი მნიშვნელობა → პროექტის კოდი (normalizeProject-ის წესით) ან null. */
export function projectToken(raw: string): string | null {
  let t = String(raw ?? "").trim().toUpperCase();
  if (!t || PROJECT_DROP.has(t)) return null;
  for (const [re, code] of KA_PROJECT) if (re.test(raw)) return code;
  t = t.replace(/[-\s]*REAL[-\s]*ESTATE([-\s]*NEW)?$/, "").replace(/\s*PRE[-\s]?SALE$/, "").trim();
  t = PROJECT_FIX[t] ?? t;
  return t || null;
}

/** დილის პროექტი: „პროექტი“, ცარიელზე „სასურველი პროექტი“. რამდენიმე → MULTI, უცნობი → OTHER, არაფერი → NONE. */
export function dealProject(primary: string[], wished: string[]): QualityProject {
  const pick = (vals: string[]) => [...new Set(vals.map(projectToken).filter((x): x is string => !!x))];
  let codes = pick(primary);
  if (!codes.length) codes = pick(wished);
  if (!codes.length) return "NONE";
  if (codes.length > 1) return "MULTI";
  return (QUALITY_PROJECTS as readonly string[]).includes(codes[0]) ? (codes[0] as QualityProject) : "OTHER";
}

/** enumeration-ის ID → ტექსტი (ან ნედლი მნიშვნელობა). */
export function enumTexts(value: unknown, items: { ID: string | number; VALUE: string }[] | undefined): string[] {
  const vals = (Array.isArray(value) ? value : [value]).filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
  const map = new Map((items ?? []).map((i) => [String(i.ID), String(i.VALUE)]));
  return vals.map((v) => map.get(String(v)) ?? String(v));
}

/** ტელეფონი ერთ ფორმატზე: მხოლოდ ციფრები, 00 / +995 / 995 მოიჭრება ქართულ 9-ნიშნა ნომერზე. 7 ციფრზე ნაკლები → null. */
export function normPhone(v: unknown): string | null {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 12 && d.startsWith("995")) d = d.slice(3);
  if (d.length === 10 && d.startsWith("0")) d = d.slice(1);
  return d.length >= 7 ? d : null;
}

export function normEmail(v: unknown): string | null {
  const s = String(v ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

/** პირადი ნომერი: მხოლოდ ციფრები, 9–11. */
export function normPersonalNo(v: unknown): string | null {
  const d = String(Array.isArray(v) ? v[0] ?? "" : v ?? "").replace(/\D/g, "");
  return d.length >= 9 && d.length <= 11 ? d : null;
}

const KA: Record<string, string> = {
  "ა": "a", "ბ": "b", "გ": "g", "დ": "d", "ე": "e", "ვ": "v", "ზ": "z", "თ": "t", "ი": "i", "კ": "k", "ლ": "l", "მ": "m", "ნ": "n", "ო": "o",
  "პ": "p", "ჟ": "zh", "რ": "r", "ს": "s", "ტ": "t", "უ": "u", "ფ": "p", "ქ": "k", "ღ": "gh", "ყ": "q", "შ": "sh", "ჩ": "ch", "ც": "ts", "ძ": "dz",
  "წ": "ts", "ჭ": "ch", "ხ": "kh", "ჯ": "j", "ჰ": "h",
};
const RU: Record<string, string> = {
  "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh", "з": "z", "и": "i", "й": "i", "к": "k", "л": "l", "м": "m", "н": "n",
  "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "", "ы": "i", "ь": "",
  "э": "e", "ю": "iu", "я": "ia",
};

/** სიტყვა ლათინურ, შედარებად ფორმაზე. */
function latinWord(w: string): string {
  let s = "";
  for (const ch of w.toLowerCase()) s += KA[ch] ?? RU[ch] ?? ch;
  s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
  // ლათინური დაწერის ვარიანტები: x/kh, w/v, y/i, c/ts (Giorgi = Giorgy, Kharaishvili = Xaraishvili).
  return s.replace(/x/g, "kh").replace(/w/g, "v").replace(/y/g, "i").replace(/c(?!h)/g, "ts");
}

/** სახელის გასაღები: სიტყვები ლათინურად, დალაგებული (რიგი არ მოქმედებს). ცარიელი → null. */
export function nameKey(...parts: unknown[]): string | null {
  const words = parts.flatMap((p) => String(p ?? "").split(/[\s,.;:()\-_/]+/)).map(latinWord).filter((w) => w.length > 1);
  if (!words.length) return null;
  return [...new Set(words)].sort().join(" ");
}

export type DupInput = { id: number; pn: string | null; phones: string[]; emails: string[]; name: string | null };
export type DupResult = { groups: Map<number, { group: number; how: number }>; suspects: Set<number> };

/**
 * დუბლიკატები: ერთნაირი პირადი ნომერი (1), ან ერთნაირი ტელეფონი (2) / ელფოსტა (4) და ერთნაირი სახელი.
 * ჯგუფი = ერთმანეთთან დაკავშირებული კონტაქტები (union-find), ჯგუფის ნომერი = ყველაზე პატარა ID.
 * „შესამოწმებელი“: ტელეფონი სხვა კონტაქტს ემთხვევა, სახელი არა, და თვითონ არცერთ ჯგუფში არაა.
 */
export function findDuplicates(rows: DupInput[]): DupResult {
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let r = x;
    while (parent.get(r)! !== r) r = parent.get(r)!;
    let c = x;
    while (parent.get(c)! !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; }
    return r;
  };
  const union = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(Math.max(ra, rb), Math.min(ra, rb)); };
  for (const r of rows) parent.set(r.id, r.id);
  const keys = new Map<string, number[]>();
  const add = (k: string, id: number) => { const l = keys.get(k); if (l) l.push(id); else keys.set(k, [id]); };
  const phoneOwners = new Map<string, { id: number; name: string | null }[]>();
  for (const r of rows) {
    if (r.pn) add(`1:${r.pn}`, r.id);
    for (const p of new Set(r.phones)) {
      if (r.name) add(`2:${p}|${r.name}`, r.id);
      const l = phoneOwners.get(p); const o = { id: r.id, name: r.name };
      if (l) l.push(o); else phoneOwners.set(p, [o]);
    }
    if (r.name) for (const e of new Set(r.emails)) add(`4:${e}|${r.name}`, r.id);
  }
  const how = new Map<number, number>();
  for (const [k, ids] of keys) {
    if (ids.length < 2) continue;
    const bit = Number(k[0]);
    for (const id of ids) { union(ids[0], id); how.set(id, (how.get(id) ?? 0) | bit); }
  }
  const groups = new Map<number, { group: number; how: number }>();
  for (const [id, h] of how) groups.set(id, { group: find(id), how: h });
  const suspects = new Set<number>();
  for (const owners of phoneOwners.values()) {
    if (owners.length < 2) continue;
    for (const o of owners) {
      if (groups.has(o.id)) continue;
      if (owners.some((x) => x.id !== o.id && x.name !== o.name)) suspects.add(o.id);
    }
  }
  return { groups, suspects };
}

export type CardSection = { layout: string; so: number; section: string; fo: number; code: string };
/** „კარტაზე არ ჩანს“ — ჩვენი შექმნილი ველები, რომლებიც ბარათზე არ არის გამოტანილი. */
export const HIDDEN_SECTION = "კარტაზე არ ჩანს";
export const HIDDEN_SO = 99;

/** crm.*.details.configuration.get → სექციები და მათი ველები; ბოლოს — ბარათზე არგამოტანილი UF ველები. */
export function cardSections(layout: string, config: unknown, customCodes: string[]): CardSection[] {
  const out: CardSection[] = [];
  const seen = new Set<string>();
  const walk = (node: any, acc: any[]) => {
    if (!node) return;
    if (Array.isArray(node)) { node.forEach((n) => walk(n, acc)); return; }
    if (node.type === "section" || (node.title && Array.isArray(node.elements))) acc.push(node);
    else if (Array.isArray(node.elements)) walk(node.elements, acc);
  };
  const sections: any[] = [];
  walk(config, sections);
  sections.forEach((s, si) => {
    const title = String(s.title || s.name || `სექცია ${si + 1}`).trim();
    (s.elements ?? []).forEach((e: any, ei: number) => {
      const code = String(e?.name ?? "").trim();
      if (!code || seen.has(code)) return;
      seen.add(code);
      out.push({ layout, so: si, section: title, fo: ei, code });
    });
  });
  customCodes.filter((c) => !seen.has(c)).sort().forEach((code, i) => out.push({ layout, so: HIDDEN_SO, section: HIDDEN_SECTION, fo: i, code }));
  return out;
}

/** დღე Bitrix-ის თარიღიდან (პორტალის დროის ზონა: თბილისი). */
export const qualityDay = (v: unknown): string | null => {
  const m = String(v ?? "").match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
};
