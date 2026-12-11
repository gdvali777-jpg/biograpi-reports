// სადემონსტრაციო (გამოგონილი) მონაცემები — Supabase-ის დაკავშირებამდე ინტერფეისის სანახავად.
// რეალური კლიენტები/თანამშრომლები აქ არ არის.
import { AdminUser, Deal, HistoryRow, ProductRow, SalesData, Stage } from "./types";

function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

const STAGES: Omit<Stage, "category_id" | "color" | "grp_locked">[] = [
  { id: "NEW", name: "დაინტერესებული კლიენტები", sort: 10, semantics: "P", grp: "lead" },
  { id: "UC_HESNDI", name: "მიიღო ზოგადი ინფორმაცია", sort: 20, semantics: "P", grp: "lead" },
  { id: "UC_UP3XBX", name: "დამუშავებული დილი", sort: 30, semantics: "P", grp: "lead" },
  { id: "UC_V9HJJ4", name: "შეთავაზება", sort: 40, semantics: "P", grp: "lead" },
  { id: "UC_71FU45", name: "აქტიური მოლაპარაკება", sort: 50, semantics: "P", grp: "active" },
  { id: "UC_CJOUU6", name: "ბინის დაჯავშნა", sort: 60, semantics: "P", grp: "booked" },
  { id: "UC_VBOXJO", name: "ხელშეკრულების გაფორმება", sort: 70, semantics: "P", grp: "booked" },
  { id: "UC_5MVO1H", name: "ბეს შეთანხმება", sort: 80, semantics: "P", grp: "booked" },
  { id: "UC_TDFF5K", name: "გადასამოწმებელი ხელშეკრულება", sort: 90, semantics: "P", grp: "contracted" },
  { id: "UC_41XZPE", name: "გადამოწმებული/პირველი ტრანში", sort: 100, semantics: "P", grp: "contracted" },
  { id: "WON", name: "დასრულება", sort: 110, semantics: "S", grp: "contracted" },
  { id: "1", name: "ფასი", sort: 200, semantics: "F", grp: "lost" },
  { id: "21", name: "Trash", sort: 210, semantics: "F", grp: "lost" },
  { id: "26", name: "ამ ეტაპზე თავს იკავებს", sort: 220, semantics: "F", grp: "lost" },
  { id: "UC_C7O4PK", name: "გაფორმდა სხვა ბინა", sort: 230, semantics: "F", grp: "lost" },
  { id: "51", name: "მომლოდინეთა სია", sort: 240, semantics: "F", grp: "waitlist" },
];

const SOURCES = [
  ["Facebook Lead", 30], ["საბროკერო კომპანია", 12], ["ზარი", 9], ["ბროკერი", 8], ["Facebook Comment", 7],
  ["ვიზიტი ოფისში", 6], ["WhatsApp", 3], ["Web (მიიღე ფასების ფორმა)", 3], ["არსებული კლიენტი", 3], ["Website Chat Respond.io", 1],
] as const;
const CHANNELS = ["FB", "Insta", "საბროკერო გადმომისამართება", "მშენებლობის ტერიტორია/ღობე", "კლიენტის რეკომენდაცია", "ვებ-გვერდი", null, null];
const PROJECTS = ["HISNI", "Hisni", "SAKENI", "MATIANI", "CHANTANI", "GARDANI", "Gardani Real estate", "DAIRA", "LIBRETO", "MOZAIKA", "Mozaika PreSale", "BARE", null];
const MANAGERS = ["მენეჯერი ა", "მენეჯერი ბ", "მენეჯერი გ", "მენეჯერი დ", "მენეჯერი ე", "მენეჯერი ვ"];
const NAMES = ["კლიენტი", "მყიდველი", "სტუმარი"];

const pick = <T,>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
function pickW(r: () => number, xs: readonly (readonly [string, number])[]) {
  const t = xs.reduce((s, x) => s + x[1], 0); let v = r() * t;
  for (const [x, w] of xs) { v -= w; if (v <= 0) return x; }
  return xs[0][0];
}

/** სამუშაო საათში მოქცეული შემთხვევითი დრო */
function workTime(r: () => number, base: number) {
  const d = new Date(base);
  const day = d.getUTCDay();
  if (day === 6) d.setUTCDate(d.getUTCDate() + 2);
  if (day === 0) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(6 + Math.floor(r() * 8), Math.floor(r() * 60), 0, 0); // 10:00–18:00 თბილისი
  return d.getTime();
}

export function demoSalesData(): SalesData {
  const r = rng(42);
  const stages: Stage[] = STAGES.map((s) => ({ ...s, category_id: 0, color: null, grp_locked: false }));
  const deals: Deal[] = []; const history: HistoryRow[] = []; const products: ProductRow[] = [];
  const now = Date.now();
  const start = Date.parse("2026-01-05T00:00:00Z");
  let hid = 1, pid = 1;
  for (let i = 0; i < 1400; i++) {
    const id = 90000 + i;
    const created = workTime(r, start + r() * (now - start - 86400000));
    const source = pickW(r, SOURCES);
    const broker = /ბროკ|საბროკ/.test(source);
    const warm = broker || /ვიზიტი|არსებული/.test(source);
    const pAdv = warm ? 0.55 : /Facebook/.test(source) ? 0.06 : 0.18;
    const path: string[] = ["NEW"];
    let t = created;
    const times = [t];
    const step = (s: string, daysMax: number) => { t = workTime(r, t + (0.3 + r() * daysMax) * 86400000); if (t > now) return false; path.push(s); times.push(t); return true; };
    let lost = false;
    if (r() < 0.8) step("UC_HESNDI", 2);
    if (r() < 0.6) step("UC_UP3XBX", 4);
    if (r() < pAdv) {
      if (step("UC_71FU45", 6) && r() < 0.75) {
        if (step("UC_CJOUU6", 8) && r() < 0.85) {
          if (step("UC_VBOXJO", 5) && r() < 0.9) {
            step("UC_TDFF5K", 4) && r() < 0.8 && step("UC_41XZPE", 6) && r() < 0.7 && step("WON", 10);
          }
        } else lost = true;
      } else lost = true;
    } else lost = r() < 0.7;
    if (lost && t < now - 86400000) step(pick(r, ["1", "21", "21", "26", "UC_C7O4PK", "51"]), 10);

    const stage_id = path[path.length - 1];
    const sold = ["UC_CJOUU6", "UC_VBOXJO", "UC_5MVO1H", "UC_TDFF5K", "UC_41XZPE", "WON"].includes(stage_id);
    const project = sold ? pick(r, PROJECTS.filter(Boolean)) : pick(r, PROJECTS);
    const area = sold ? Math.round((38 + r() * 90) * 10) / 10 : null;
    const sqm = sold ? Math.round(1100 + r() * 1300) : null;
    const total = area && sqm ? Math.round(area * sqm) : null;
    deals.push({
      id, title: `გარიგება #${id}`, category_id: 0, stage_id, type_id: "SALE",
      source_id: source, source_name: source, channel: pick(r, CHANNELS), project_raw: project,
      block: sold ? pick(r, ["1", "2", "3"]) : null, floor: sold ? String(2 + Math.floor(r() * 14)) : null,
      apartment_no: sold ? String(10 + Math.floor(r() * 380)) : null, apt_type: sold ? pick(r, ["სტუდიო", "1-საძინებლიანი", "2-საძინებლიანი", "3-საძინებლიანი"]) : null,
      area, price_sqm: sqm, total_price: total, amount: total ?? 0, currency: "USD",
      assigned_by_id: null, assigned_name: pick(r, MANAGERS), contact_id: null, contact_name: `${pick(r, NAMES)} ${i + 1}`,
      comments: r() < 0.3 ? pick(r, ["დაინტერესებულია ზედა სართულით", "სურს განვადება 24 თვით", "ხედი ქალაქზე", "მეორედ მოვა ოფისში"]) : null,
      utm_source: null, utm_campaign: null,
      date_create: new Date(created).toISOString(), date_modify: new Date(t).toISOString(), closedate: null, closed: stage_id === "WON",
      contract_date: ["UC_TDFF5K", "UC_41XZPE", "WON"].includes(stage_id)
        ? new Date(times[path.findIndex((x) => ["UC_TDFF5K", "UC_41XZPE", "WON"].includes(x))] + 4 * 3600e3).toISOString().slice(0, 10) : null,
      contract_cancel_date: null,
    });
    path.forEach((s, k) => history.push({ id: hid++, deal_id: id, stage_id: s, type_id: k ? 2 : 1, created_time: new Date(times[k]).toISOString() }));
    if (sold && area && sqm) products.push({ row_id: pid++, deal_id: id, product_id: null, product_name: `ბინა ${deals[deals.length - 1].apartment_no}`, price: sqm, quantity: area, measure: "მ²", sum: total });
  }
  // სადემონსტრაციო 24 სთ ტასკები ბოლო 30 დღის გარიგებებზე
  const tasks: SalesData["tasks"] = [];
  let tid = 1;
  for (const d of deals) {
    const c = Date.parse(d.date_create);
    if (Date.now() - c > 30 * 864e5) continue;
    const dl = c + 864e5;
    const done = r() < 0.8 ? c + r() * 1.6 * 864e5 : null;
    tasks.push({ id: tid++, deal_id: d.id, kind: "24h", title: `24 სთ — პირველი კონტაქტი: ${d.title}`, responsible_id: null, status: done ? 5 : 2,
      created_at: new Date(c + 5000).toISOString(), deadline: new Date(dl).toISOString(), closed_at: done && done < Date.now() ? new Date(done).toISOString() : null });
  }
  for (let i = 1; i < deals.length; i += 9) { deals[i].contact_id = 5000 + i; deals[i - 1].contact_id = 5000 + i; }
  return {
    deals, stages, history, products, holidays: [], tasks,
    fieldMap: [
      { key: "project", field_code: "UF_CRM_DEMO_1", label_ka: "პროექტი" },
      { key: "channel", field_code: "UF_CRM_DEMO_2", label_ka: "რა არხით გაიგო ინფორმაცია" },
    ],
    settings: {
      work_schedule: { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 },
      cycle_start_group: "active",
      sync: { categories: [0], since: "2026-01-01" },
      source_groups: {
        "Facebook Lead": "ციფრული", "Facebook Comment": "ციფრული", WhatsApp: "ციფრული", "Web (მიიღე ფასების ფორმა)": "ციფრული",
        "Website Chat Respond.io": "ციფრული", "საბროკერო კომპანია": "ბროკერები & პარტნიორები", ბროკერი: "ბროკერები & პარტნიორები",
        ზარი: "ზარები", "ვიზიტი ოფისში": "ოფისის ვიზიტი", "არსებული კლიენტი": "არსებული კლიენტები & რეფერალი",
      },
      project_aliases: {},
      bitrix_portal_url: "https://crm.biograpi.ge",
    },
  };
}

export const demoUsers: AdminUser[] = [
  { id: "u1", email: "admin@biograpi.ge", full_name: "ადმინისტრატორი", role: "admin", modules: ["sales", "marketing", "finance"], active: true, last_sign_in_at: new Date().toISOString(), confirmed_at: "2026-12-01" },
  { id: "u2", email: "sales.head@biograpi.ge", full_name: "გაყიდვების ხელმძღვანელი", role: "user", modules: ["sales"], active: true, last_sign_in_at: "2026-12-05T09:12:00Z", confirmed_at: "2026-12-02" },
  { id: "u3", email: "marketing@biograpi.ge", full_name: "მარკეტინგი", role: "user", modules: ["marketing"], active: true, invited_at: "2026-12-06T10:00:00Z" },
  { id: "u4", email: "finance@biograpi.ge", full_name: "ფინანსები", role: "user", modules: ["finance"], active: false, confirmed_at: "2026-11-20" },
];
