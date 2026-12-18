// ფასების გადამოწმება: biograpi.ge ↔ Bitrix24 catalog, field by field. Pure (page + vitest).
// The RPC finance_price_check returns both sides' raw values; the OK / DIFF rules live here only.

export type PriceCheckPayload = {
  synced_at: { bitrix: string | null; site: string | null } | null;
  blocks: Record<string, number>;
  rows: unknown[][];
};

export const PC_FIELDS = ["status", "block", "floor", "price", "ppm", "area", "rooms"] as const;
export type PcField = (typeof PC_FIELDS)[number];
export const PC_FIELD_LABEL: Record<PcField, string> = {
  status: "სტატუსი",
  block: "ბლოკი",
  floor: "სართული",
  price: "ფასი, $",
  ppm: "1 მ² ფასი, $",
  area: "ფართი, მ²",
  rooms: "საძინებლები",
};

/** OK — equal; DIFF — different or present on one side only; NA — empty on both sides (not counted). */
export type Verdict = "OK" | "DIFF" | "NA";
export type Cell = { site: string | null; bitrix: string | null; verdict: Verdict };
export type PcKind = "both" | "site_only" | "bitrix_only";
export type PcRow = {
  key: string;
  project: string;
  siteId: number | null;
  bitrixId: number | null;
  pagePath: string | null;
  aptNo: string;
  layout: string | null;
  kind: PcKind;
  cells: Record<PcField, Cell>;
  diffs: number;
};

/** Tolerances: price ±$1, price per m² ±$0.5, area ±0.01 m² (rounding). */
export const PC_TOLERANCE = { price: 1, ppm: 0.5, area: 0.01 } as const;
/** Projects whose Bitrix PROPERTY_75 holds bedrooms; elsewhere it holds rooms (= bedrooms + 1). */
export const ROOMS_ARE_BEDROOMS = new Set(["LIBRETTO"]);
export const FREE_STATUS = "თავისუფალი";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const x = typeof v === "number" ? v : Number(String(v).replace(/\s/g, ""));
  return Number.isFinite(x) ? x : null;
};
const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};
const fmt2 = (x: number | null) => (x === null ? null : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(x));

function numCell(a: unknown, b: unknown, tol: number): Cell {
  const x = num(a);
  const y = num(b);
  const verdict: Verdict = x === null && y === null ? "NA" : x === null || y === null ? "DIFF" : Math.abs(x - y) <= tol + 1e-9 ? "OK" : "DIFF";
  return { site: fmt2(x), bitrix: fmt2(y), verdict };
}

function textCell(a: string | null, b: string | null, same: (x: string, y: string) => boolean): Cell {
  const verdict: Verdict = a === null && b === null ? "NA" : a === null || b === null ? "DIFF" : same(a, b) ? "OK" : "DIFF";
  return { site: a, bitrix: b, verdict };
}

const sameFloor = (x: string, y: string) => {
  const a = Number(x);
  const b = Number(y);
  return Number.isFinite(a) && Number.isFinite(b) ? a === b : x.toUpperCase() === y.toUpperCase();
};

/** Bitrix bedrooms: PROPERTY_180 when filled, else PROPERTY_75 (rooms − 1, or as-is for ROOMS_ARE_BEDROOMS). */
export function bitrixBedrooms(project: string, bedrooms: unknown, rooms: unknown): number | null {
  const b = num(bedrooms);
  if (b !== null) return b;
  const r = num(rooms);
  if (r === null) return null;
  return ROOMS_ARE_BEDROOMS.has(project.toUpperCase()) ? r : Math.max(0, r - 1);
}

export function blockCell(project: string, site: string | null, bitrix: string | null, blocksOnSite: number | undefined): Cell {
  // Single-block projects (Sakeni, Mozaika) keep the Bitrix block empty: that is not a difference.
  if (site !== null && bitrix === null && (blocksOnSite ?? 0) === 1) return { site, bitrix: null, verdict: "OK" };
  return textCell(site, bitrix, (a, b) => a.toUpperCase() === b.toUpperCase());
}

export function parsePriceCheck(p: PriceCheckPayload): PcRow[] {
  const out: PcRow[] = [];
  for (const r of p.rows ?? []) {
    if (!Array.isArray(r)) continue;
    const [project, siteId, bitrixId, pagePath, aptNo, layout, sStatus, bStatus, sBlock, bBlock, sFloor, bFloor,
      sPrice, bPrice, sPpm, bPpm, sArea, bArea, sBed, bBed, bRooms] = r;
    const proj = str(project) ?? "—";
    const sid = num(siteId);
    const bid = num(bitrixId);
    const kind: PcKind = sid !== null && bid !== null ? "both" : sid !== null ? "site_only" : "bitrix_only";
    const sb = num(sBed);
    const bb = bitrixBedrooms(proj, bBed, bRooms);
    const cells: Record<PcField, Cell> = {
      status: textCell(str(sStatus), str(bStatus), (a, b) => a === b && a === FREE_STATUS),
      block: blockCell(proj, str(sBlock), str(bBlock), p.blocks?.[proj]),
      floor: textCell(str(sFloor), str(bFloor), sameFloor),
      price: numCell(sPrice, bPrice, PC_TOLERANCE.price),
      ppm: numCell(sPpm, bPpm, PC_TOLERANCE.ppm),
      area: numCell(sArea, bArea, PC_TOLERANCE.area),
      rooms: { site: sb === null ? null : String(sb), bitrix: bb === null ? null : String(bb), verdict: sb === null && bb === null ? "NA" : sb === bb ? "OK" : "DIFF" },
    };
    if (kind === "site_only") for (const f of PC_FIELDS) cells[f] = { site: cells[f].site, bitrix: null, verdict: "DIFF" };
    if (kind === "bitrix_only") for (const f of PC_FIELDS) cells[f] = { site: null, bitrix: cells[f].bitrix, verdict: "DIFF" };
    const diffs = PC_FIELDS.filter((f) => cells[f].verdict === "DIFF").length;
    out.push({ key: `${sid ?? "-"}:${bid ?? "-"}`, project: proj, siteId: sid, bitrixId: bid, pagePath: str(pagePath), aptNo: str(aptNo) ?? "—", layout: str(layout), kind, cells, diffs });
  }
  return out;
}

export type PcSummary = {
  apartments: number;
  withDiff: number;
  siteOnly: number;
  bitrixOnly: number;
  byField: Record<PcField, { ok: number; diff: number }>;
  byProject: { project: string; apartments: number; withDiff: number; diffs: number }[];
};

export function priceCheckSummary(rows: PcRow[]): PcSummary {
  const byField = Object.fromEntries(PC_FIELDS.map((f) => [f, { ok: 0, diff: 0 }])) as PcSummary["byField"];
  const proj = new Map<string, { project: string; apartments: number; withDiff: number; diffs: number }>();
  for (const r of rows) {
    for (const f of PC_FIELDS) {
      if (r.cells[f].verdict === "OK") byField[f].ok++;
      else if (r.cells[f].verdict === "DIFF") byField[f].diff++;
    }
    const p = proj.get(r.project) ?? { project: r.project, apartments: 0, withDiff: 0, diffs: 0 };
    p.apartments++;
    if (r.diffs) p.withDiff++;
    p.diffs += r.diffs;
    proj.set(r.project, p);
  }
  return {
    apartments: rows.length,
    withDiff: rows.filter((r) => r.diffs > 0).length,
    siteOnly: rows.filter((r) => r.kind === "site_only").length,
    bitrixOnly: rows.filter((r) => r.kind === "bitrix_only").length,
    byField,
    byProject: [...proj.values()].sort((a, b) => b.withDiff - a.withDiff || a.project.localeCompare(b.project)),
  };
}

export const siteApartmentUrl = (pagePath: string) => `https://biograpi.ge/ka/${pagePath.replace(/^\/+/, "")}`;
export const bitrixProductUrl = (id: number) => `https://crm.biograpi.ge/crm/product/show/${id}/`;

export function demoPriceCheckPayload(): PriceCheckPayload {
  const rows: unknown[][] = [];
  const projects = ["HISNI", "SAKENI", "GARDANI"];
  for (let i = 0; i < 12; i++) {
    const p = projects[i % 3];
    const price = 100000 + i * 7350;
    rows.push([p, 1000 + i, 50000 + i, `demo/${p}-${i}`, String(10 + i), "ტიპი " + (i % 4), FREE_STATUS, i === 4 ? "დაჯავშნილი" : FREE_STATUS,
      p === "SAKENI" ? "SAKENI" : `${p}1`, p === "SAKENI" ? null : `${p}1`, String(3 + (i % 9)), String(3 + (i % 9) + (i === 7 ? 1 : 0)),
      price, i === 2 ? price + 1500 : price, 2200, i === 9 ? 2250 : 2200, 50 + i, 50 + i, 1 + (i % 3), null, 2 + (i % 3)]);
  }
  rows.push(["HISNI", null, 59999, null, "999", "ტიპი X", null, FREE_STATUS, null, "HISNI2", null, "12", null, 180000, null, 2300, null, 78.3, null, null, 3]);
  return { synced_at: { bitrix: new Date().toISOString(), site: new Date().toISOString() }, blocks: { HISNI: 3, SAKENI: 1, GARDANI: 1 }, rows };
}
