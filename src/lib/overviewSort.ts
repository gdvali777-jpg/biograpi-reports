import { pct } from "./format";

/** სვეტის მიმართულება. `asc` = ↑, `desc` = ↓. */
export type SortDir = "asc" | "desc";

export type ColumnSort<K extends string> = { key: K; dir: SortDir };

export type SourceSortKey = "source" | "leads" | "contracted" | "conversion";
export type RespSortKey = "name" | "sold" | "leads" | "conversion" | "lead" | "cycle";

export type SourceRow = { source: string; leads: number; contracted: number };
export type RespRow = {
  name: string;
  sold: number;
  leads: number;
  contracted: number;
  lead: number | null;
  cycle: number | null;
};

/** პირველი დაწკაპუნების მიმართულება. აქტიური სვეტის გამეორება ამას აბრუნებს. */
export const SOURCE_DEFAULT_DIR: Record<SourceSortKey, SortDir> = {
  source: "asc",
  leads: "desc",
  contracted: "desc",
  conversion: "desc",
};

export const RESP_DEFAULT_DIR: Record<RespSortKey, SortDir> = {
  name: "asc",
  sold: "desc",
  leads: "desc",
  conversion: "desc",
  lead: "asc",
  cycle: "asc",
};

/** გვერდის ჩატვირთვისას: წყაროები ლიდების კლებადობით, პირები გაყიდვების კლებადობით. */
export const DEFAULT_SOURCE_SORT: ColumnSort<SourceSortKey> = { key: "leads", dir: "desc" };
export const DEFAULT_RESP_SORT: ColumnSort<RespSortKey> = { key: "sold", dir: "desc" };

const KA = "ka";

/**
 * ახალ სვეტზე — იმ სვეტის ნაგულისხმევი მიმართულება.
 * აქტიურ სვეტზე — `asc` ↔ `desc`.
 */
export function toggleSort<K extends string>(
  current: ColumnSort<K>,
  key: K,
  defaults: Readonly<Record<K, SortDir>>,
): ColumnSort<K> {
  if (current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: defaults[key] };
}

function firstDiff(cmps: number[]): number {
  for (const cmp of cmps) if (cmp !== 0) return cmp;
  return 0;
}

function cmpNum(a: number, b: number, dir: SortDir): number {
  const diff = a - b;
  return dir === "asc" ? diff : -diff;
}

function cmpText(a: string, b: string, dir: SortDir): number {
  const diff = a.localeCompare(b, KA);
  return dir === "asc" ? diff : -diff;
}

/** `null` / არარიცხვი (ეკრანზე „—“) ყოველთვის ბოლოშია, ორივე მიმართულებაზე. */
function cmpNullsLast(a: number | null | undefined, b: number | null | undefined, dir: SortDir): number {
  const aMissing = a === null || a === undefined || !Number.isFinite(a);
  const bMissing = b === null || b === undefined || !Number.isFinite(b);
  if (aMissing || bMissing) {
    if (aMissing && bMissing) return 0;
    return aMissing ? 1 : -1;
  }
  return cmpNum(a, b, dir);
}

/** `pct`: 0 ლიდი → `null`, არა 0%. */
function conversion(contracted: number, leads: number): number | null {
  const value = pct(contracted, leads);
  return value === null || !Number.isFinite(value) ? null : value;
}

function compareSources(a: SourceRow, b: SourceRow, sort: ColumnSort<SourceSortKey>): number {
  const bySource = cmpText(a.source, b.source, "asc");
  const byLeadsDesc = cmpNum(a.leads, b.leads, "desc");
  const byContractedDesc = cmpNum(a.contracted, b.contracted, "desc");
  switch (sort.key) {
    case "source":
      return firstDiff([cmpText(a.source, b.source, sort.dir), byLeadsDesc, byContractedDesc]);
    case "leads":
      return firstDiff([cmpNum(a.leads, b.leads, sort.dir), byContractedDesc, bySource]);
    case "contracted":
      return firstDiff([cmpNum(a.contracted, b.contracted, sort.dir), byLeadsDesc, bySource]);
    case "conversion":
      return firstDiff([
        cmpNullsLast(conversion(a.contracted, a.leads), conversion(b.contracted, b.leads), sort.dir),
        byLeadsDesc,
        byContractedDesc,
        bySource,
      ]);
  }
}

function compareResp(a: RespRow, b: RespRow, sort: ColumnSort<RespSortKey>): number {
  const byName = cmpText(a.name, b.name, "asc");
  const bySoldDesc = cmpNum(a.sold, b.sold, "desc");
  const byLeadsDesc = cmpNum(a.leads, b.leads, "desc");
  switch (sort.key) {
    case "name":
      return firstDiff([cmpText(a.name, b.name, sort.dir), bySoldDesc, byLeadsDesc]);
    case "sold":
      return firstDiff([cmpNum(a.sold, b.sold, sort.dir), byLeadsDesc, byName]);
    case "leads":
      return firstDiff([cmpNum(a.leads, b.leads, sort.dir), bySoldDesc, byName]);
    case "conversion":
      return firstDiff([
        cmpNullsLast(conversion(a.contracted, a.leads), conversion(b.contracted, b.leads), sort.dir),
        bySoldDesc,
        byLeadsDesc,
        byName,
      ]);
    case "lead":
      return firstDiff([cmpNullsLast(a.lead, b.lead, sort.dir), bySoldDesc, byLeadsDesc, byName]);
    case "cycle":
      return firstDiff([cmpNullsLast(a.cycle, b.cycle, sort.dir), bySoldDesc, byLeadsDesc, byName]);
  }
}

export function sortSources<T extends SourceRow>(rows: readonly T[], sort: ColumnSort<SourceSortKey>): T[] {
  return rows.slice().sort((a, b) => compareSources(a, b, sort));
}

export function sortResponsible<T extends RespRow>(rows: readonly T[], sort: ColumnSort<RespSortKey>): T[] {
  return rows.slice().sort((a, b) => compareResp(a, b, sort));
}
