// IT & CRM → „ბინები: Bitrix24 ↔ საიტი“. RPC apartment_check_report აბრუნებს მხოლოდ სხვაობიან ბინებს
// (დაწყვილება და შედარება სერვერზეა, იხ. 20261219170000_itcrm_apartment_check.sql). აქ: ტიპები, ფილტრი, ექსპორტი.

export const APARTMENT_CHECK_REPORT_KEY = "apartment_check";

export type AptKind = "diff" | "only_site" | "only_bx" | "nfs";
export type AptField = "price" | "status" | "area" | "floor" | "ppm" | "layout" | "bedrooms";

export const APT_FIELDS: AptField[] = ["price", "status", "area", "floor", "ppm", "layout", "bedrooms"];
export const APT_FIELD_LABEL: Record<AptField, string> = {
  price: "ფასი", status: "სტატუსი", area: "ფართი", floor: "სართული", ppm: "კვ/მ ფასი", layout: "განლაგება", bedrooms: "საძინებლები",
};
export const APT_KIND_LABEL: Record<AptKind, string> = {
  diff: "განსხვავდება", only_site: "მხოლოდ საიტზე", only_bx: "მხოლოდ Bitrix-ში", nfs: "NFS · საიტზე დაჯავშნილი",
};
export const APT_PROJECT_LABEL: Record<string, string> = {
  SAKENI: "საკენი", HISNI: "ჰისნი", CHANTANI: "ჭანტანი", MATIANI: "მატიანი", BARE: "ბარე", DAIRA: "დაირა",
  MOZAIKA: "მოზაიკა", GARDANI: "გარდანი", LIBRETTO: "ლიბრეტო",
};

export type AptRow = {
  kind: AptKind;
  project: string;
  block: string | null;
  apt_no: string;
  site_id: number | null;
  bx_id: number | null;
  bx_dups: number;
  diffs: AptField[];
  site_price: number | null; bx_price: number | null;
  site_status: string | null; bx_status: string | null;
  site_area: number | null; bx_area: number | null;
  site_floor: string | null; bx_floor: string | null;
  site_ppm: number | null; bx_ppm: number | null;
  site_layout: string | null; bx_layout: string | null;
  site_bedrooms: number | null; bx_bedrooms: number | null;
  page_path: string | null;
};

export type AptTotals = { site: number; bitrix: number; matched: number; ok: number; diff: number; only_site: number; only_bx: number; nfs: number; bx_with_dups: number };
export type AptPayload = {
  synced_at: string | null;
  error: string | null;
  totals: AptTotals;
  by_field: Partial<Record<AptField, number>>;
  rows: AptRow[];
};

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const int = (v: unknown): number => num(v) ?? 0;
const str = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === "" ? null : String(v));
const KINDS: AptKind[] = ["diff", "only_site", "only_bx", "nfs"];

export function parseAptPayload(data: unknown): AptPayload {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, any>;
  const t = (o.totals ?? {}) as Record<string, unknown>;
  const bf = (o.by_field ?? {}) as Record<string, unknown>;
  const by_field: Partial<Record<AptField, number>> = {};
  for (const f of APT_FIELDS) if (bf[f] !== undefined) by_field[f] = int(bf[f]);
  const rows: AptRow[] = (Array.isArray(o.rows) ? o.rows : [])
    .filter((r: any) => r && KINDS.includes(r.kind))
    .map((r: any) => ({
      kind: r.kind as AptKind,
      project: String(r.project ?? ""),
      block: str(r.block),
      apt_no: String(r.apt_no ?? ""),
      site_id: num(r.site_id),
      bx_id: num(r.bx_id),
      bx_dups: int(r.bx_dups),
      diffs: (Array.isArray(r.diffs) ? r.diffs : []).filter((d: unknown): d is AptField => APT_FIELDS.includes(d as AptField)),
      site_price: num(r.site_price), bx_price: num(r.bx_price),
      site_status: str(r.site_status), bx_status: str(r.bx_status),
      site_area: num(r.site_area), bx_area: num(r.bx_area),
      site_floor: str(r.site_floor), bx_floor: str(r.bx_floor),
      site_ppm: num(r.site_ppm), bx_ppm: num(r.bx_ppm),
      site_layout: str(r.site_layout), bx_layout: str(r.bx_layout),
      site_bedrooms: num(r.site_bedrooms), bx_bedrooms: num(r.bx_bedrooms),
      page_path: str(r.page_path),
    }));
  return {
    synced_at: str(o.synced_at),
    error: str(o.error),
    totals: {
      site: int(t.site), bitrix: int(t.bitrix), matched: int(t.matched), ok: int(t.ok), diff: int(t.diff),
      only_site: int(t.only_site), only_bx: int(t.only_bx), nfs: int(t.nfs), bx_with_dups: int(t.bx_with_dups),
    },
    by_field,
    rows,
  };
}

/** ფილტრი: ჯგუფი ("" = სამივე პრობლემური, NFS-ის გარეშე), პროექტი, ველი, ძებნა ბინის ნომრით. */
export type AptFilters = { kind: "" | AptKind; project: string; field: "" | AptField; q: string };
export const EMPTY_APT_FILTERS: AptFilters = { kind: "", project: "", field: "", q: "" };

export function filterAptRows(rows: AptRow[], f: AptFilters): AptRow[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter((r) =>
    (f.kind ? r.kind === f.kind : r.kind !== "nfs")
    && (!f.project || r.project === f.project)
    && (!f.field || r.diffs.includes(f.field))
    && (!q || r.apt_no.toLowerCase() === q || `${r.block ?? ""} ${r.apt_no}`.toLowerCase().includes(q)));
}

export const aptProjectLabel = (code: string) => APT_PROJECT_LABEL[code] ?? code;
export function aptRowsForExport(rows: AptRow[]): (string | number | null)[][] {
  const head = [
    "ჯგუფი", "პროექტი", "ბლოკი", "ბინა", "რა განსხვავდება",
    "ფასი Bitrix", "ფასი საიტი", "სხვაობა USD", "სტატუსი Bitrix", "სტატუსი საიტი",
    "ფართი Bitrix", "ფართი საიტი", "სართული Bitrix", "სართული საიტი", "კვ/მ Bitrix", "კვ/მ საიტი",
    "განლაგება Bitrix", "განლაგება საიტი", "საძინებლები Bitrix", "საძინებლები საიტი",
    "Bitrix პროდუქტის ID", "Bitrix-ში ჩანაწერი ამ ბინაზე", "საიტის ID",
  ];
  return [head, ...rows.map((r) => [
    APT_KIND_LABEL[r.kind], aptProjectLabel(r.project), r.block, r.apt_no, r.diffs.map((d) => APT_FIELD_LABEL[d]).join(", "),
    r.bx_price, r.site_price, r.bx_price !== null && r.site_price !== null ? Math.round((r.site_price - r.bx_price) * 100) / 100 : null,
    r.bx_status, r.site_status, r.bx_area, r.site_area, r.bx_floor, r.site_floor, r.bx_ppm, r.site_ppm,
    r.bx_layout, r.site_layout, r.bx_bedrooms, r.site_bedrooms, r.bx_id, r.bx_dups || null, r.site_id,
  ])];
}

export function demoAptPayload(): AptPayload {
  const base = {
    block: null, site_id: 1, bx_id: 100, bx_dups: 1, site_floor: "5", bx_floor: "5", site_ppm: 2400, bx_ppm: 2400,
    site_layout: "ტესერა", bx_layout: "ტესერა", site_bedrooms: 2, bx_bedrooms: null, page_path: null,
  };
  return parseAptPayload({
    synced_at: new Date().toISOString(), error: null,
    totals: { site: 3768, bitrix: 3814, matched: 3768, ok: 3600, diff: 3, only_site: 0, only_bx: 1, nfs: 1, bx_with_dups: 1294 },
    by_field: { price: 1, status: 2, area: 1 },
    rows: [
      { ...base, kind: "diff", project: "HISNI", block: "HISNI1", apt_no: "523", diffs: ["price", "area", "floor"], site_price: 225830, bx_price: 196118.5, site_status: "თავისუფალი", bx_status: "თავისუფალი", site_area: 102.65, bx_area: 106.01, site_floor: "36", bx_floor: "35", bx_dups: 5 },
      { ...base, kind: "diff", project: "DAIRA", apt_no: "12", diffs: ["status"], site_price: 150000, bx_price: 150000, site_status: "თავისუფალი", bx_status: "დაჯავშნილი", site_area: 62.5, bx_area: 62.5 },
      { ...base, kind: "diff", project: "SAKENI", apt_no: "40", diffs: ["status"], site_price: 210000, bx_price: 210000, site_status: "თავისუფალი", bx_status: "ჯავშნის რიგი", site_area: 80, bx_area: 80 },
      { ...base, kind: "only_bx", project: "HISNI", block: "HISNI2", apt_no: "595", site_id: null, diffs: [], site_price: null, bx_price: 80920.4, site_status: null, bx_status: "თავისუფალი", site_area: null, bx_area: 40.2, site_floor: null, site_ppm: null, site_layout: null, site_bedrooms: null },
      { ...base, kind: "nfs", project: "HISNI", block: "HISNI3", apt_no: "41", diffs: [], site_price: 129697.35, bx_price: 129697.35, site_status: "დაჯავშნილი", bx_status: "NFS", site_area: 64.24, bx_area: 64.24 },
    ],
  });
}
