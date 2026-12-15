// სადემონსტრაციო (გამოგონილი) მონაცემები „კონტაქტის გარიგებები“ ჩანართისთვის. რეალური კლიენტები აქ არ არის.
import type { ContactDeal, ContactDealsReport, ContactRow } from "./contactDeals";
import { tbilisiDayOf } from "./contactDeals";

const STAGE_NAME: Record<string, string> = {
  UC_C7O4PK: "გაფორმდა სხვა ბინა",
  "27": "სხვა ბინა დაჯავშნა.",
  NEW: "დაინტერესებული კლიენტები",
  UC_UP3XBX: "დამუშავებული დილი",
  UC_71FU45: "აქტიური მოლაპარაკება",
  UC_5MVO1H: "ბეს შეთანხმება",
  UC_CJOUU6: "ბინის დაჯავშნა",
  UC_VBOXJO: "ხელშეკრულების გაფორმება",
  UC_JZUOYF: "დახარვეზებული ხელშეკრულება",
  UC_TDFF5K: "გადასამოწმებელი ხელშეკრულება",
  UC_41XZPE: "გადამოწმებული/პირველი ტრანში",
  WON: "დასრულება",
};
const OTHER = ["NEW", "UC_UP3XBX", "UC_71FU45", "UC_5MVO1H", "UC_CJOUU6", "UC_VBOXJO"];
const CONTRACT = ["UC_JZUOYF", "UC_TDFF5K", "UC_41XZPE", "WON"];
const PROJECTS = ["HISNI", "SAKENI", "MATIANI", "GARDANI", "DAIRA", "Chantani", "LIBRETO", null];
const MANAGERS = ["მენეჯერი ა", "მენეჯერი ბ", "მენეჯერი გ", "მენეჯერი დ"];

function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

/** 48 გამოგონილი კონტაქტი ბოლო ~120 დღეზე, მათ შორის 2 შექმნის თარიღით (fallback). */
export function demoContactDeals(pii: boolean, from: string | null, to: string | null, now = Date.now()): ContactDealsReport {
  const r = rng(42);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const all: ContactRow[] = [];
  let dealId = 95000;
  for (let i = 0; i < 48; i++) {
    const contactId = 76000 + i * 7;
    const deals: ContactDeal[] = [];
    const hasC7 = r() < 0.55;
    const has27 = !hasC7 || r() < 0.2;
    const contracted = r() < 0.6;
    const make = (stage: string, daysAgo: number, trigger: boolean, fallback = false): ContactDeal => ({
      deal_id: dealId++,
      stage_id: stage,
      stage_name: STAGE_NAME[stage],
      is_trigger: trigger,
      project_raw: pick(PROJECTS),
      block: r() < 0.7 ? pick(["A", "B", "C", "1", "2"]) : null,
      floor: r() < 0.85 ? String(2 + Math.floor(r() * 14)) : null,
      apartment_no: r() < 0.8 ? String(10 + Math.floor(r() * 180)) : null,
      price_usd: Math.round(55000 + r() * 140000),
      manager: pick(MANAGERS),
      stage_at: new Date(now - daysAgo * 864e5 - Math.floor(r() * 8) * 3600e3).toISOString(),
      stage_at_is_fallback: fallback,
    });
    const base = Math.floor(r() * 120);
    if (hasC7) deals.push(make("UC_C7O4PK", base, true, i === 5 || i === 17));
    if (has27) deals.push(make("27", Math.max(0, base - Math.floor(r() * 10)), true));
    if (contracted) deals.push(make(pick(CONTRACT), Math.max(0, base - 2 - Math.floor(r() * 20)), false));
    if (r() < 0.4) deals.push(make(pick(OTHER), base + 5 + Math.floor(r() * 30), false));
    const triggers = deals.filter((d) => d.is_trigger);
    const stamps = triggers.map((d) => d.stage_at!).sort();
    const last = stamps.length ? stamps[stamps.length - 1] : null;
    all.push({
      contact_id: contactId,
      contact_name: pii ? `სადემო კლიენტი ${i + 1}` : null,
      deal_count: deals.length,
      trigger_stages: [...new Set(triggers.map((d) => d.stage_id))].sort(),
      has_contracted: contracted,
      flagged: hasC7 && !contracted,
      last_trigger_at: last,
      deals: deals.sort((a, b) => Date.parse(b.stage_at!) - Date.parse(a.stage_at!) || b.deal_id - a.deal_id),
    });
  }
  const inside = (iso: string | null) => {
    const day = tbilisiDayOf(iso);
    return !!day && (!from || day >= from) && (!to || day <= to);
  };
  const contacts = all
    .filter((c) => c.deals.some((d) => d.is_trigger && inside(d.stage_at)))
    .sort((a, b) => (b.last_trigger_at ?? "").localeCompare(a.last_trigger_at ?? "") || a.contact_id - b.contact_id);
  const fallback = contacts.reduce((n, c) => n + c.deals.filter((d) => d.is_trigger && d.stage_at_is_fallback && inside(d.stage_at)).length, 0);
  return {
    meta: {
      can_view_pii: pii,
      from,
      to,
      basis: "stage_entered_at",
      total_contacts: contacts.length,
      truncated: false,
      cap: 3000,
      trigger_stage_ids: ["UC_C7O4PK", "27"],
      fallback_trigger_deals: fallback,
      generated_at: new Date(now).toISOString(),
    },
    contacts,
  };
}
