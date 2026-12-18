// Price check (ფასების გადამოწმება): Bitrix24 product catalog ↔ the public biograpi.ge apartment catalogue.
// Pure mappers, used by bitrix-sync and by vitest. Both sides are only read.
import { parseBitrixNumber } from "./domain.ts";

/** biograpi.ge project id → Bitrix PROPERTY_70 code and the grid page slug (floors come from that page). */
export const PRICE_PROJECTS: Record<number, { code: string; slug: string | null }> = {
  1: { code: "SAKENI", slug: "sa" },
  4: { code: "HISNI", slug: "hi1" },
  7: { code: "CHANTANI", slug: "ch" },
  8: { code: "MATIANI", slug: "mt" },
  9: { code: "BARE", slug: "br" },
  10: { code: "DAIRA", slug: "dr" },
  11: { code: "MOZAIKA", slug: null },
  12: { code: "GARDANI", slug: "gd" },
  13: { code: "LIBRETTO", slug: "lb" },
};

export const SITE_ORIGIN = "https://biograpi.ge";
export const SITE_BACKEND = "https://backend.biograpi.ge/webapi/v1";
/** Apartment-like units only: parking and commercial are not compared. */
export const SITE_UNIT_TYPES = ["ბინა", "პენტჰაუსი"] as const;
/** Site status id 17 = Available (თავისუფალი). */
export const SITE_STATUS_FREE = 17;

export const CATALOG_SELECT = [
  "ID", "NAME", "PRICE", "CURRENCY_ID", "ACTIVE",
  "PROPERTY_70", "PROPERTY_71", "PROPERTY_73", "PROPERTY_74", "PROPERTY_75", "PROPERTY_77", "PROPERTY_83",
  "PROPERTY_84", "PROPERTY_85", "PROPERTY_87", "PROPERTY_115", "PROPERTY_120", "PROPERTY_180",
] as const;

/** crm.product.list property value: { valueId, value } | [{…}] | scalar. */
export function propValue(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.length ? propValue(v[0]) : null;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return o.value ?? o.VALUE ?? null;
  }
  return v;
}

const text = (v: unknown): string | null => {
  const x = propValue(v);
  if (x === null || x === undefined) return null;
  const s = String(x).trim();
  return s === "" ? null : s;
};
const num = (v: unknown): number | null => parseBitrixNumber(propValue(v));

export function catalogRow(p: Record<string, unknown>, syncedAt: string) {
  return {
    id: Number(p.ID),
    name: text(p.NAME),
    price: num(p.PRICE),
    currency: text(p.CURRENCY_ID),
    active: text(p.ACTIVE) !== "N",
    project: text(p.PROPERTY_70)?.toUpperCase() ?? null,
    block: text(p.PROPERTY_71),
    floor: text(p.PROPERTY_73),
    apt_no: text(p.PROPERTY_74),
    rooms: num(p.PROPERTY_75),
    bedrooms: num(p.PROPERTY_180),
    area_living: num(p.PROPERTY_77),
    area_summer: num(p.PROPERTY_83),
    area_total: num(p.PROPERTY_84),
    ppm: num(p.PROPERTY_85),
    ppm_terrace: num(p.PROPERTY_87),
    unit_type: text(p.PROPERTY_115),
    status: text(p.PROPERTY_120),
    synced_at: syncedAt,
  };
}

/** "2200|USD" → { value: 2200, currency: "USD" } */
export function siteMoney(v: unknown): { value: number | null; currency: string | null } {
  if (v === null || v === undefined || v === "") return { value: null, currency: null };
  const [a, b] = String(v).split("|");
  return { value: parseBitrixNumber(a), currency: b?.trim() || null };
}

/** Site layout type (status list name) → bedrooms; studio = 0. */
export function siteBedrooms(typeName: string | null | undefined): number | null {
  switch ((typeName ?? "").toLowerCase()) {
    case "studio": return 0;
    case "onebedroom": return 1;
    case "twobedroom": return 2;
    case "threebedroom": return 3;
    case "fourbedroom": return 4;
    default: return null;
  }
}

/** page_path "block-hisni-apartments/4-318-217" → project 4, block 318. */
export function sitePathIds(pagePath: string | null | undefined): { projectId: number | null; blockId: number | null } {
  const m = /\/(\d+)-(\d+)-[^/]+$/.exec(pagePath ?? "");
  return m ? { projectId: Number(m[1]), blockId: Number(m[2]) } : { projectId: null, blockId: null };
}

export type SiteFloor = { id: number; block_id: number; number: string | null };
export type SiteBlock = { id: number; project_id: number; code: string | null; name: string | null };

/** /api/apartment-catalogue + floors and blocks from the project pages → public.site_apartments rows. */
export function siteRows(
  catalogue: { apartments?: any[]; types?: any[]; status?: any[]; projects?: any[] },
  floors: Map<number, SiteFloor>,
  blocks: Map<number, SiteBlock>,
  syncedAt: string,
) {
  const statusName = new Map<number, string>();
  const statusTitle = new Map<number, string>();
  for (const s of catalogue.status ?? []) {
    statusName.set(Number(s.id), String(s.name ?? ""));
    statusTitle.set(Number(s.id), String(s.extra_attributes?.title ?? s.name ?? ""));
  }
  const types = new Map<number, any>();
  for (const t of catalogue.types ?? []) types.set(Number(t.id), t);
  const projectName = new Map<number, string>();
  for (const p of catalogue.projects ?? []) projectName.set(Number(p.id), String(p.name ?? ""));

  const rows: Record<string, unknown>[] = [];
  for (const a of catalogue.apartments ?? []) {
    const unit = a.property_type == null ? null : String(a.property_type);
    if (!unit || !(SITE_UNIT_TYPES as readonly string[]).includes(unit)) continue;
    const { projectId, blockId } = sitePathIds(a.page_path);
    const t = types.get(Number(a.type_id));
    const pid = projectId ?? (t ? Number(t.project_id) : null);
    const fl = floors.get(Number(a.floor_id));
    const bl = blocks.get(fl?.block_id ?? blockId ?? -1);
    const price = siteMoney(a.price);
    const ppm = siteMoney(a.price_per_m2);
    const ppmT = siteMoney(a.terrace_price);
    const sid = Number(a.status_id);
    rows.push({
      id: Number(a.id),
      project_id: pid,
      project_code: pid != null ? PRICE_PROJECTS[pid]?.code ?? null : null,
      project_name: pid != null ? projectName.get(pid) ?? null : null,
      block_id: fl?.block_id ?? blockId,
      block_code: bl?.code ?? null,
      block_name: bl?.name ?? null,
      floor_id: a.floor_id == null ? null : Number(a.floor_id),
      floor: fl?.number ?? null,
      apt_no: a.number == null ? null : String(a.number).trim(),
      type_name: t?.name ?? null,
      bedrooms: t ? siteBedrooms(statusName.get(Number(t.type_id))) : null,
      unit_type: unit,
      status_id: Number.isFinite(sid) ? sid : null,
      status: statusTitle.get(sid) ?? null,
      price: price.value,
      currency: price.currency ?? ppm.currency,
      ppm: ppm.value,
      ppm_terrace: ppmT.value,
      area: parseBitrixNumber(a.space),
      page_path: a.page_path ?? null,
      synced_at: syncedAt,
    });
  }
  return rows;
}

/** pages/show binding data → floors and blocks. */
export function pageFloorsAndBlocks(page: any): { floors: SiteFloor[]; blocks: SiteBlock[] } {
  const floors: SiteFloor[] = [];
  const blocks: SiteBlock[] = [];
  for (const b of page?.blocks ?? []) {
    for (const db of b?.data?.data_bindings ?? []) {
      const data: any[] = Array.isArray(db?.binding?.data) ? db.binding.data : [];
      if (db?.name === "floors") {
        for (const f of data) floors.push({ id: Number(f.id), block_id: Number(f.block_id), number: f.number == null ? null : String(f.number) });
      } else if (db?.name === "blocks" || db?.name === "active_project") {
        for (const x of data) blocks.push({ id: Number(x.id), project_id: Number(x.project_id), code: x.code ?? null, name: x.name ?? null });
      }
    }
  }
  return { floors, blocks };
}

/** Same cadence as the payments: once a day with the 22:00 run. */
export const PRICE_CHECK_EVERY_HOURS = 20;
export function priceCheckDue(doneAt: string | null | undefined, now = Date.now()): boolean {
  if (!doneAt) return true;
  const t = Date.parse(doneAt);
  return !Number.isFinite(t) || now - t >= PRICE_CHECK_EVERY_HOURS * 3600_000;
}
