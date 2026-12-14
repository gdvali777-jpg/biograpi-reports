// demo_citizenship-ის ნორმალიზაცია. დაუმეპავი იწერება «სხვა»-დ და ითვლება,
// რომ მოგვიანებით ცნობარში გადავიდეს. ნაგავი (. / g / jhv) «უცნობი»-ა, არა სხვა.

export type NormKind = "country" | "unknown" | "unmatched";

export type NormResult = {
  display: string;
  kind: NormKind;
};

const JUNK = new Set([".", "g", "jhv", "ჰგ", "დასადსასდ"]);

const ALIASES: [string, string][] = [
  ["საქართველო", "საქართველო"],
  ["საქართველოს", "საქართველო"],
  ["საქართველი", "საქართველო"],
  ["საქართგველო", "საქართველო"],
  ["საქართელლო", "საქართველო"],
  ["საქართელო", "საქართველო"],
  ["საქ", "საქართველო"],
  ["georgia", "საქართველო"],
  ["ქართველი", "საქართველო"],
  ["ge", "საქართველო"],
  ["geo", "საქართველო"],
  ["israel", "ისრაელი"],
  ["israeli", "ისრაელი"],
  ["ისრაელი", "ისრაელი"],
  ["state of israel", "ისრაელი"],
  ["რუსეთი", "რუსეთი"],
  ["russia", "რუსეთი"],
  ["russian", "რუსეთი"],
  ["russian (federation)", "რუსეთი"],
  ["russian federation", "რუსეთი"],
  ["რუსეთის ფედერაცია", "რუსეთი"],
  ["azerbaijan", "აზერბაიჯანი"],
  ["აზერბაიჯანი", "აზერბაიჯანი"],
  ["republic of azerbaijan", "აზერბაიჯანი"],
  ["usa", "აშშ"],
  ["united states", "აშშ"],
  ["united states of america", "აშშ"],
  ["the united states of america", "აშშ"],
  ["(the) united states of america", "აშშ"],
  ["ამერიკის შეერთებული შტატები", "აშშ"],
  ["აშშ", "აშშ"],
  ["შეერთებული შტატები", "აშშ"],
  ["უკრაინა", "უკრაინა"],
  ["უკრაინი", "უკრაინა"],
  ["ukraine", "უკრაინა"],
  ["იტალიი", "იტალია"],
  ["იტალია", "იტალია"],
  ["italy", "იტალია"],
  ["armenia", "სომხეთი"],
  ["სომხეთი", "სომხეთი"],
  ["republic of armenia", "სომხეთი"],
  ["გერმანია", "გერმანია"],
  ["germany", "გერმანია"],
  ["deutsch", "გერმანია"],
  ["deutschland", "გერმანია"],
  ["deutsch(land)", "გერმანია"],
  ["belarus", "ბელარუსი"],
  ["ბელარუსი", "ბელარუსი"],
  ["republic of belarus", "ბელარუსი"],
  ["netherlads", "ნიდერლანდები"],
  ["netherlands", "ნიდერლანდები"],
  ["ლიტვა", "ლიტვა"],
  ["ლიეტუვა", "ლიტვა"],
  ["iran", "ირანი"],
  ["ირანი", "ირანი"],
  ["czech", "ჩეხეთი"],
  ["czechia", "ჩეხეთი"],
  ["czech republic", "ჩეხეთი"],
  ["ჩეხეთი", "ჩეხეთი"],
  ["bulgaria", "ბულგარეთი"],
  ["ბულგარეთი", "ბულგარეთი"],
  ["portugal", "პორტუგალია"],
  ["პორტუგალია", "პორტუგალია"],
  ["egypt", "ეგვიპტე"],
  ["ეგვიპტე", "ეგვიპტე"],
  ["kazakhstan", "ყაზახეთი"],
  ["ყაზახეთი", "ყაზახეთი"],
  ["turkey", "თურქეთი"],
  ["თურქეთი", "თურქეთი"],
  ["india", "ინდოეთი"],
  ["ინდოეთი", "ინდოეთი"],
  ["france", "საფრანგეთი"],
  ["საფრანგეთი", "საფრანგეთი"],
  ["australia", "ავსტრალია"],
  ["ავსტრალია", "ავსტრალია"],
  ["კანადა", "კანადა"],
  ["turkmenistan", "თურქმენეთი"],
  ["switzerland", "შვეიცარია"],
  ["sweden", "შვედეთი"],
  ["the kyrgyz republic", "ყირგიზეთი"],
];

const ALIAS = new Map(ALIASES.map(([raw, label]) => [raw.toLowerCase(), label]));

/** Bitrix enum UF_CRM_1686574329354. უცნობი ID დაუმეპავად ითვლება. */
export const COUNTRY_ENUM: Record<string, string> = {
  "538": "საქართველო",
  "539": "აზერბაიჯანი",
  "540": "რუსეთი",
  "541": "სომხეთი",
  "542": "ყაზახეთი",
  "543": "ირანი",
  "544": "ისრაელი",
  "545": "დიდი ბრიტანეთი",
  "546": "ჩინეთი",
  "547": "უკრაინა",
  "548": "იაპონია",
  "549": "შუა აღმოსავლეთის ქვეყნები",
  "550": "ინდოეთი",
  "551": "გერმანია",
  "552": "ნიდერლანდები",
  "553": "საფრანგეთი",
  "554": "ჩეხეთი",
  "555": "პოლონეთი",
  "556": "ესტონეთი",
  "557": "ბელარუსია",
  "558": "ლატვია",
  "559": "იტალია",
  "560": "საბერძნეთი",
  "561": "აშშ",
  "562": "კანადა",
  "563": "ავსტრალია",
  "564": "აფრიკის ქვეყნები",
  "565": "სხვა",
  "609": "თურქეთი",
  "617": "ეგვიპტე",
};

export function foldCitizenship(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function normalizeCitizenship(raw: string | null | undefined): NormResult {
  if (raw == null) return { display: "უცნობი", kind: "unknown" };
  const folded = foldCitizenship(raw);
  if (!folded) return { display: "უცნობი", kind: "unknown" };
  const key = folded.toLowerCase();
  if (JUNK.has(key)) return { display: "უცნობი", kind: "unknown" };
  const mapped = ALIAS.get(key);
  if (mapped) return { display: mapped, kind: "country" };
  return { display: "სხვა", kind: "unmatched" };
}

export function normalizeCountry(raw: string | null | undefined): NormResult {
  if (raw == null) return { display: "უცნობი", kind: "unknown" };
  const folded = foldCitizenship(raw);
  if (!folded) return { display: "უცნობი", kind: "unknown" };
  if (/^\d+$/.test(folded)) {
    const label = COUNTRY_ENUM[folded];
    if (!label) return { display: "დაუმეპავი", kind: "unmatched" };
    return { display: label, kind: "country" };
  }
  return normalizeCitizenship(folded);
}

export type NormRow = {
  label: string;
  count: number;
  sold: number;
  cvr: number | null;
  kind: NormKind;
};

export type NormSummary = {
  total: number;
  filled: number;
  fillRate: number | null;
  mapped: number;
  unknown: number;
  unmatched: number;
  rows: NormRow[];
};

export function summarizeNorm(
  values: readonly { raw: string | null; sold: boolean }[],
  normalize: (raw: string | null) => NormResult,
): NormSummary {
  const buckets = new Map<string, NormRow>();
  let filled = 0;
  let mapped = 0;
  let unknown = 0;
  let unmatched = 0;
  for (const value of values) {
    const folded = value.raw == null ? "" : foldCitizenship(value.raw);
    if (folded) filled += 1;
    const norm = normalize(value.raw);
    if (norm.kind === "unknown") unknown += 1;
    else if (norm.kind === "unmatched") unmatched += 1;
    else mapped += 1;
    const row = buckets.get(norm.display) ?? { label: norm.display, count: 0, sold: 0, cvr: null, kind: norm.kind };
    row.count += 1;
    if (value.sold) row.sold += 1;
    buckets.set(norm.display, row);
  }
  const rows = [...buckets.values()]
    .map((row) => ({ ...row, cvr: row.count ? row.sold / row.count : null }))
    .sort((a, b) => {
      const rank = (kind: NormKind) => (kind === "country" ? 0 : kind === "unmatched" ? 1 : 2);
      const byKind = rank(a.kind) - rank(b.kind);
      if (byKind) return byKind;
      return b.count - a.count || a.label.localeCompare(b.label, "ka");
    });
  const total = values.length;
  return {
    total,
    filled,
    fillRate: total ? filled / total : null,
    mapped,
    unknown,
    unmatched,
    rows,
  };
}
