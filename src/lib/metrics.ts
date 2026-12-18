import { Calendar, workMinutes } from "./worktime";
import { normalizeProject } from "./brand";
import { displayChannelLabel, excelPrice } from "./domain";
import { sourceKey } from "./sourceFilter";
import { Deal, Group, GROUP_RANK, HistoryRow, ProductRow, SalesData, Stage } from "./types";
import { isTrashStage } from "./trash";

export type Segment = { stage_id: string; stage: string; grp: Group; from: number; to: number; minutes: number; open: boolean };

export type EnrichedDeal = Deal & {
  project: string;
  source: string;
  sourceGroup: string;
  channelLabel: string;
  responsible: string;
  stageName: string;
  grp: Group;
  outcome: "won" | "lost" | "open";
  maxRank: number;               // 1..4 — ყველაზე შორს მიღწეული ფანელის ეტაპი
  segments: Segment[];
  leadMin: number | null;        // შექმნა → „გადასამოწმებელი ხელშეკრულება“ (ან წაგება / დღემდე, თუ ღიაა)
  leadOpen: boolean;
  cycleMin: number | null;       // სამუშაოს დაწყება → „გადასამოწმებელი ხელშეკრულება“ (ან წაგება / დღემდე)
  cycleOpen: boolean;
  cycleStart: number | null;
  closedAt: number | null;
  contractAt: number | null;     // პირველად „გადასამოწმებელ ხელშეკრულებაზე“ (თუ გამოტოვა — პირველ კონტრაქტის ეტაპზე)
  bookedAt: number | null;       // პირველად „დაჯავშნილის“ ჯგუფზე ან მის შემდეგ
  /** ეტაპი მოცემულ მომენტში (ისტორიიდან); null — თუ გარიგება ჯერ არ არსებობდა. */
  stageAt(t: number): Segment | null;
  createdMs: number;
  apt: { area: number | null; priceSqm: number | null; total: number | null; products: ProductRow[] };
};

export const UNKNOWN_STAGE = "__unknown";

export function enrich(data: SalesData, cal: Calendar, nowMs = Date.now()): EnrichedDeal[] {
  const stages = new Map<string, Stage>(data.stages.map((s) => [s.id, s]));
  const histBy = new Map<number, HistoryRow[]>();
  for (const h of data.history) {
    const a = histBy.get(h.deal_id);
    if (a) a.push(h); else histBy.set(h.deal_id, [h]);
  }
  const prodBy = new Map<number, ProductRow[]>();
  for (const p of data.products) {
    const a = prodBy.get(p.deal_id);
    if (a) a.push(p); else prodBy.set(p.deal_id, [p]);
  }
  const cycleRank = GROUP_RANK[data.settings.cycle_start_group] ?? 2;
  const projMemo = new Map<string | null, string>();
  const projectOf = (raw: string | null) => {
    let v = projMemo.get(raw);
    if (v === undefined) { v = normalizeProject(raw, data.settings.project_aliases); projMemo.set(raw, v); }
    return v;
  };
  const grpOf = (id: string): Group => stages.get(id)?.grp ?? (id === UNKNOWN_STAGE ? "lead" : "other");
  const nameOf = (id: string) => (id === UNKNOWN_STAGE ? "(უცნობი ეტაპი)" : stages.get(id)?.name ?? id);

  type Heavy = Pick<EnrichedDeal, "segments" | "leadMin" | "cycleMin" | "cycleStart" | "closedAt" | "maxRank" | "contractAt" | "bookedAt">;
  // Lead / Cycle Time მთავრდება „გადასამოწმებელ ხელშეკრულებაზე“ პირველად გადასვლისას (17.12.2026)
  const verifyIds = new Set(data.stages.filter((st) => st.name.trim() === "გადასამოწმებელი ხელშეკრულება").map((st) => st.id));
  const bookedRank = GROUP_RANK.booked ?? 3;

  // მძიმე ნაწილი (ისტორია → ეტაპები, Lead/Cycle Time) — მხოლოდ საჭიროებისას, თითო გარიგებაზე ერთხელ
  function computeHeavy(d: any): Heavy {
    const created: number = d.createdMs;
    const outcome: EnrichedDeal["outcome"] = d.outcome;
    const hist = (histBy.get(d.id) ?? []).slice().sort((a, b) => Date.parse(a.created_time) - Date.parse(b.created_time) || a.id - b.id);
    const events: { stage_id: string; t: number }[] = hist.map((h) => ({ stage_id: h.stage_id, t: Date.parse(h.created_time) }));
    if (!events.length) events.push({ stage_id: d.stage_id, t: created });
    else if (events[0].t > created + 60_000 && hist[0].type_id !== 1) events.unshift({ stage_id: UNKNOWN_STAGE, t: created });
    if (events[0].t > created) events[0].t = created;
    if (events[events.length - 1].stage_id !== d.stage_id) {
      events.push({ stage_id: d.stage_id, t: Math.max(events[events.length - 1].t, Date.parse(d.date_modify ?? d.date_create)) });
    }
    // ზედიზედ იგივე ეტაპის გაერთიანება
    const ev = events.filter((e, i) => i === 0 || e.stage_id !== events[i - 1].stage_id);

    let closedAt: number | null = null;
    if (outcome === "won") closedAt = ev.find((e) => grpOf(e.stage_id) === "contracted")?.t ?? null;
    if (outcome === "lost") {
      for (let i = ev.length - 1; i >= 0; i--) {
        if (grpOf(ev[i].stage_id) !== "lost") break;
        closedAt = ev[i].t;
      }
    }
    // პირველი „გადასამოწმებელი ხელშეკრულება“; თუ ეს ეტაპი გამოტოვა — პირველი კონტრაქტის ჯგუფის ეტაპი
    const contractAt = ev.find((e) => verifyIds.has(e.stage_id))?.t ?? ev.find((e) => grpOf(e.stage_id) === "contracted")?.t ?? null;
    const bookedAt = ev.find((e) => (GROUP_RANK[grpOf(e.stage_id)] ?? 0) >= bookedRank)?.t ?? null;
    const endMs = contractAt ?? (outcome === "lost" ? closedAt : null) ?? nowMs;

    const segments: Segment[] = ev.map((e, i) => {
      const last = i === ev.length - 1;
      const to = last ? (outcome === "open" ? nowMs : e.t) : ev[i + 1].t;
      return {
        stage_id: e.stage_id, stage: nameOf(e.stage_id), grp: grpOf(e.stage_id),
        from: e.t, to, minutes: workMinutes(e.t, to, cal), open: last && outcome === "open",
      };
    });

    let maxRank = 1;
    for (const e of ev) maxRank = Math.max(maxRank, GROUP_RANK[grpOf(e.stage_id)] ?? 1);

    const cs = ev.find((e) => (GROUP_RANK[grpOf(e.stage_id)] ?? 0) >= cycleRank)?.t ?? null;
    const cycleStart = cs !== null && cs <= endMs ? cs : null;
    return {
      segments, maxRank, closedAt, cycleStart, contractAt, bookedAt,
      leadMin: workMinutes(created, endMs, cal),
      cycleMin: cycleStart !== null ? workMinutes(cycleStart, endMs, cal) : null,
    };
  }

  // getter-ები prototype-ზე (თითო ობიექტზე ხარჯი არ აქვს). ყურადღება: {...deal} ამ ველებს არ აკოპირებს.
  class EDeal {
    __h?: Heavy;
    stageAt(this: any, t: number): Segment | null {
      const segs: Segment[] = this.segments;
      let hit: Segment | null = null;
      for (const sg of segs) { if (sg.from <= t) hit = sg; else break; }
      return hit;
    }
  }
  for (const k of ["segments", "leadMin", "cycleMin", "cycleStart", "closedAt", "maxRank", "contractAt", "bookedAt"] as const) {
    Object.defineProperty(EDeal.prototype, k, { get(this: any) { return (this.__h ??= computeHeavy(this))[k]; }, enumerable: false, configurable: true });
  }

  return data.deals.map((d) => {
    const created = Date.parse(d.date_create);
    const grp = grpOf(d.stage_id);
    const outcome: EnrichedDeal["outcome"] = grp === "contracted" ? "won" : grp === "lost" || grp === "cancel" || grp === "change" ? "lost" : "open";

    const products = prodBy.get(d.id) ?? [];
    const sqmRow = products.length ? products.find((p) => /მ²|მ2|კვ|m2|m²|sq/i.test(p.measure ?? "") && (p.quantity ?? 0) > 1) : undefined;
    const area = d.sq_m ?? d.area ?? sqmRow?.quantity ?? null;
    const priceSqm = d.price_sqm ?? sqmRow?.price ?? (area && (d.price ?? d.total_price) ? (d.price ?? d.total_price)! / area : null);
    const productsTotal = products.reduce((s, p) => s + (p.sum ?? 0), 0);
    const total = excelPrice(d) ?? (productsTotal || null);

    const source = sourceKey(d.source_name);
    return Object.assign(new EDeal(), d, {
      project: projectOf(d.project_raw),
      source,
      sourceGroup: data.settings.source_groups[source] ?? "სხვა",
      channelLabel: displayChannelLabel(d.info_channel, d.channel),
      responsible: d.assigned_name || "(უცნობი)",
      stageName: nameOf(d.stage_id),
      grp, outcome,
      leadOpen: outcome === "open", cycleOpen: outcome === "open",
      createdMs: created,
      apt: { area, priceSqm, total: total ?? (d.amount || null), products },
    }) as unknown as EnrichedDeal;
  });
}

// ------------------------------------------------------------------ aggregation helpers
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** `#/sales` ზედა „არხი“ ფილტრი. ყველა გაყიდვების ტაბი ამ სიას იყენებს, ჯავშანი/SLA-ს გარდა. */
export function channelFilterOptions(deals: readonly { channelLabel: string }[]): string[] {
  return [...new Set(deals.map((deal) => deal.channelLabel))].sort((a, b) => a.localeCompare(b, "ka"));
}

export function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const a = m.get(k);
    if (a) a.push(x); else m.set(k, [x]);
  }
  return m;
}

export type FunnelCounts = { leads: number; active: number; booked: number; contracted: number };
export function funnel(deals: EnrichedDeal[]): FunnelCounts {
  let active = 0, booked = 0, contracted = 0;
  for (const d of deals) {
    // Trash (21): ლიდად ითვლება, აქტიურად / დაჯავშნილად — არა (GD 18.12.2026).
    const trash = isTrashStage(d.stage_id);
    if (d.maxRank >= 2 && !trash) active++;
    if (d.maxRank >= 3 && !trash) booked++;
    if (d.maxRank >= 4) contracted++;
  }
  return { leads: deals.length, active, booked, contracted };
}

export type TimingScope = "won" | "closed" | "all";
export function inScope(d: EnrichedDeal, scope: TimingScope) {
  return scope === "all" ? true : scope === "closed" ? d.outcome !== "open" : d.outcome === "won";
}

export type StageStat = { stage_id: string; stage: string; grp: Group; sort: number; count: number; avg: number | null; median: number | null };
export function stageStats(deals: EnrichedDeal[], stages: Stage[], includeOpen: boolean): StageStat[] {
  const sort = new Map(stages.map((s) => [s.id, s.sort]));
  const m = new Map<string, { s: Segment; xs: number[] }>();
  for (const d of deals) for (const s of d.segments) {
    if (s.open && !includeOpen) continue;
    if (!s.open && s.to === s.from) continue; // დახურვის საბოლოო ეტაპი (დრო არ ითვლება)
    const e = m.get(s.stage_id) ?? { s, xs: [] };
    e.xs.push(s.minutes);
    m.set(s.stage_id, e);
  }
  return [...m.values()].map(({ s, xs }) => ({
    stage_id: s.stage_id, stage: s.stage, grp: s.grp, sort: sort.get(s.stage_id) ?? 9999,
    count: xs.length, avg: avg(xs), median: median(xs),
  })).sort((a, b) => a.sort - b.sort);
}
