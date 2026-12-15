// Biograpi Living-ის ფეის-ბრენდების ფერები (Brand Guideline, „Color breakdowns“).
// ფერი მიჰყვება პროექტს (იდენტობა) — ყველა გრაფიკზე ერთი და იგივე.
export const PROJECT_COLORS: Record<string, string> = {
  SAKENI: "#416ec3",
  MATIANI: "#f58746",
  HISNI: "#8c9b48",
  CHANTAN: "#204037",
  BARE: "#8d2a46",
  DAIRA: "#c8a734",
  LIBRETTO: "#2a9390",
  MOZAIKA: "#058a9c",
  GARDANI: "#e27050",
};
export const NEUTRAL = "#9a9083";
export const BRAND = { red: "#b63a32", warm: "#f0ebd4", black: "#1a1120" };
/** გაფრთხილების (ქარვისფერი) ტოკენი — styles.css-ის --warn-ის ტოლი. წითელი მხოლოდ შეცდომისთვისაა. */
export const WARN = "#b77a00";
export const projectColor = (p: string) => PROJECT_COLORS[p] ?? NEUTRAL;

export const NO_PROJECT = "(არ არის მითითებული)";
export const MULTI_PROJECT = "რამდენიმე პროექტი";

const DROP = new Set(["AFTER_HOURS", "FU1_SENT", "ALL PROJECT", "ALL PROJECTS"]);
const FIX: Record<string, string> = { LIBRETO: "LIBRETTO", CHANTANI: "CHANTAN", "HISNI III": "HISNI", HISNI3: "HISNI" };

/** Bitrix-ის „პროექტი“ ველის მნიშვნელობის ნორმალიზება (HISNI / Hisni / Gardani Real estate → GARDANI). */
export function normalizeProject(raw: string | null | undefined, aliases: Record<string, string> = {}): string {
  if (!raw) return NO_PROJECT;
  if (aliases[raw]) return aliases[raw];
  const tokens = raw.split(",").map((t) => t.trim().toUpperCase()).filter((t) => t && !DROP.has(t));
  const clean = [...new Set(tokens.map((t) => {
    let s = t.replace(/[-\s]*REAL[-\s]*ESTATE([-\s]*NEW)?$/, "").replace(/\s*PRE[-\s]?SALE$/, "").trim();
    s = FIX[s] ?? s;
    return s;
  }))];
  if (!clean.length) return NO_PROJECT;
  if (clean.length > 1) return MULTI_PROJECT;
  return aliases[clean[0]] ?? clean[0];
}
