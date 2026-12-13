// სადემონსტრაციო (გამოგონილი) მონაცემები — Supabase-ის დაკავშირებამდე ინტერფეისის სანახავად.
// რეალური კლიენტები/თანამშრომლები აქ არ არის.
import { REPORT_KEYS, MODULE_KEYS, tbilisiDay } from "./domain";
import { AdminUser, Deal, DealType, HistoryRow, ProductRow, SalesData, Stage } from "./types";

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
  { id: "UC_JZUOYF", name: "დახარვეზებული ხელშეკრულება", sort: 105, semantics: "P", grp: "contracted" },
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

function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + delta)).toISOString().slice(0, 10);
}

export function demoSalesData(nowMs = Date.now()): SalesData {
  const r = rng(42);
  const stages: Stage[] = [
    ...STAGES.map((s) => ({ ...s, category_id: 0, color: null, grp_locked: false })),
    { id: "30", name: "ხელშეკრულების გაუქმება", sort: 300, semantics: "F", grp: "cancel", category_id: 0, color: null, grp_locked: false },
    { id: "31", name: "ბინის ცვლილება", sort: 310, semantics: "P", grp: "change", category_id: 0, color: null, grp_locked: false },
    { id: "C3:2", name: "ბინის ცვლილება", sort: 10, semantics: "P", grp: "aftersale", category_id: 3, color: null, grp_locked: false },
    { id: "C3:LOSE", name: "ხელშეკრულების გაუქმება", sort: 20, semantics: "F", grp: "aftersale", category_id: 3, color: null, grp_locked: false },
    { id: "C3:WON", name: "დასრულება", sort: 30, semantics: "S", grp: "aftersale", category_id: 3, color: null, grp_locked: false },
    { id: "C4:NEW", name: "გაუქმებული ხელშეკრულება", sort: 10, semantics: "F", grp: "other", category_id: 4, color: null, grp_locked: false },
  ];
  const deals: Deal[] = []; const history: HistoryRow[] = []; const products: ProductRow[] = [];
  const now = nowMs;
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
    const heard = pick(r, CHANNELS);
    const block = sold ? pick(r, ["1", "2", "3"]) : null;
    const floor = sold ? String(2 + Math.floor(r() * 14)) : null;
    const aptNo = sold ? String(10 + Math.floor(r() * 380)) : null;
    const aptType = sold ? pick(r, ["სტუდიო", "1-საძინებლიანი", "2-საძინებლიანი", "3-საძინებლიანი"]) : null;
    deals.push({
      id, title: `გარიგება #${id}`, category_id: 0, stage_id, type_id: "SALE",
      source_id: source, source_name: source, channel: heard, project_raw: project,
      block, floor, apartment_no: aptNo, apartment: aptNo, apt_type: aptType,
      area, sq_m: area, price_sqm: sqm, total_price: total, price: total, amount: total ?? 0, currency: "USD",
      assigned_by_id: null, assigned_name: pick(r, MANAGERS), contact_id: null, contact_name: `${pick(r, NAMES)} ${i + 1}`,
      personal_id: sold ? String(10000000000 + i) : null, info_channel: heard, commission: null, cancel_commission: null, cancel_penalty: null, cancel_type: null, product_type: sold ? "420" : null, changed_deal_id: null, change_type: null, change_date: null,
      deal_type: (["UC_TDFF5K", "UC_41XZPE", "UC_JZUOYF", "WON"].includes(stage_id) ? "sale" : "other") as DealType,
      comments: r() < 0.3 ? pick(r, ["დაინტერესებულია ზედა სართულით", "სურს განვადება 24 თვით", "ხედი ქალაქზე", "მეორედ მოვა ოფისში"]) : null,
      utm_source: null, utm_campaign: null,
      date_create: new Date(created).toISOString(), date_modify: new Date(t).toISOString(), closedate: null, closed: stage_id === "WON",
      contract_date: ["UC_TDFF5K", "UC_41XZPE", "UC_JZUOYF", "WON"].includes(stage_id)
        ? new Date(times[path.findIndex((x) => ["UC_TDFF5K", "UC_41XZPE", "UC_JZUOYF", "WON"].includes(x))] + 4 * 3600e3).toISOString().slice(0, 10) : null,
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
  // გაუქმება და ბინის ცვლილება — ნოემბერი/დეკემბერი 2026, რომ ორივე თვის ფილტრზე ჩანდეს.
  // სვოპი (changed_deal_id) გაყიდვაში არ ითვლება, თუნდაც ეტაპი „დასრულება“ იყოს.
  const extra: Array<[DealType, string, number, string, string, number, number, string, string, string | null, string | null]> = [
    ["cancel", "30", 0, "2026-11-03", "HISNI", 12, 40, "66000", "დემო კლიენტი გ1", null, null],
    ["cancel", "30", 0, "2026-11-12", "GARDANI", 8, 55, "98000", "დემო კლიენტი გ2", null, null],
    ["cancel", "30", 0, "2026-11-19", "SAKENI", 3, 70, "120000", "დემო კლიენტი გ3", null, null],
    ["cancel", "30", 0, "2026-12-02", "HISNI", 6, 48, "81000", "დემო კლიენტი გ4", null, null],
    ["cancel", "30", 0, "2026-12-08", "GARDANI", 15, 33, "54000", "დემო კლიენტი გ5", null, null],
    ["cancel", "30", 0, "2026-12-11", "MATIANI", 9, 90, "160000", "დემო კლიენტი გ6", null, null],
    ["change", "31", 0, "2026-11-27", "MATIANI", 12, 80, "140000", "დემო კლიენტი ც1", "88001", "420"],
    ["change", "31", 0, "2026-11-18", "HISNI", 4, 62, "110000", "დემო კლიენტი ც2", "88002", "სართულის ცვლილება"],
    ["change", "31", 0, "2026-12-05", "GARDANI", 7, 44, "76000", "დემო კლიენტი ც3", "88003", "310"],
    ["sale", "WON", 0, "2026-12-09", "HISNI", 5, 50, "99000", "დემო კლიენტი ც4", "88004", null],
    ["cancel", "C3:LOSE", 3, "2026-11-03", "HISNI", 12, 40, "66000", "დემო კლიენტი დუბლი", null, null],
    ["sale", "C3:WON", 3, "2026-11-20", "HISNI", 2, 30, "50000", "დემო კლიენტი C3", null, null],
  ];
  extra.forEach((row, i) => {
    const [kind, stage, category, day, project, floor, sqm, price, client, changed, changeType] = row;
    const id = 99000 + i;
    const priceN = Number(price);
    deals.push({
      id, title: kind === "change" ? `ბინის ცვლილება #${id}` : `გაუქმება #${id}`, category_id: category, stage_id: stage, type_id: "SALE",
      source_id: "ბროკერი", source_name: "ბროკერი", channel: "საბროკერო გადმომისამართება", info_channel: "საბროკერო გადმომისამართება", project_raw: project,
      block: "1", floor: String(floor), apartment_no: String(200 + i), apartment: String(200 + i), apt_type: changeType && kind === "change" ? changeType : "2-საძინებლიანი",
      area: sqm, sq_m: sqm, price_sqm: Math.round(priceN / sqm), total_price: priceN, price: priceN, amount: priceN, currency: "USD",
      assigned_by_id: null, assigned_name: "მენეჯერი ა", contact_id: 7000 + i, contact_name: client,
      personal_id: `0000000000${i}`, commission: kind === "change" ? 1500 : null, cancel_commission: kind === "cancel" ? 250 : null,
      cancel_penalty: kind === "cancel" ? 19765.9 : null, cancel_type: kind === "cancel" ? "ჯარიმიანი" : null,
      product_type: kind === "change" ? "420" : "420", changed_deal_id: changed, change_type: changeType, change_date: kind === "change" ? day : null,
      deal_type: kind === "sale" && stage.startsWith("C3:") ? "other" : kind,
      comments: kind === "change" ? "ბინის ცვლილება — გაყიდვების ჯამში არ შედის" : "ხელშეკრულება გაუქმდა",
      utm_source: null, utm_campaign: null,
      date_create: `${day}T06:00:00.000Z`, date_modify: `${day}T08:00:00.000Z`, closedate: null, closed: true,
      contract_date: day, contract_cancel_date: kind === "cancel" ? day : null,
    });
    history.push({ id: hid++, deal_id: id, stage_id: stage, type_id: 1, created_time: `${day}T06:00:00.000Z` });
  });

  // ჯავშნის SLA: აქტიური OK, ზღვარი 7/8, 2025-ის ჩარჩენილი, გასული და ხელახალი შესვლა.
  const today = tbilisiDay(now);
  const at = (day: string, hour = 6) => `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
  type Fixture = {
    id: number; stage: string; project: string; floor: string; apt: string; client: string; manager: string;
    booked: string; comment?: string | null; deadline?: string | null;
    path?: { stage: string; at: string }[];
  };
  const fixtures: Fixture[] = [
    { id: 45265, stage: "UC_5MVO1H", project: "HISNI", floor: "7", apt: "23", client: "ნინო ბერიძე", manager: "მენეჯერი ა", booked: "2025-04-18", deadline: "2025-05-01" },
    { id: 63303, stage: "UC_CJOUU6", project: "SAKENI", floor: "4", apt: "18", client: "გიორგი კაპანაძე", manager: "მენეჯერი ბ", booked: "2025-11-02", deadline: "2025-11-20" },
    { id: 63304, stage: "UC_CJOUU6", project: "SAKENI", floor: "4", apt: "19", client: "მარიამ წიკლაური", manager: "მენეჯერი ბ", booked: "2025-08-14" },
    { id: 63305, stage: "UC_VBOXJO", project: "GARDANI", floor: "9", apt: "41", client: "ლევან ხარაიშვილი", manager: "მენეჯერი გ", booked: "2025-03-20" },
    { id: 63306, stage: "UC_5MVO1H", project: "GARDANI", floor: "2", apt: "8", client: "თამარ გელაშვილი", manager: "მენეჯერი გ", booked: "2025-12-11" },
    { id: 63307, stage: "UC_CJOUU6", project: "MATIANI", floor: "11", apt: "76", client: "სალომე მჭედლიძე", manager: "მენეჯერი დ", booked: "2025-06-01" },
    { id: 63308, stage: "UC_VBOXJO", project: "MATIANI", floor: "6", apt: "30", client: "დავით ნადირაძე", manager: "მენეჯერი დ", booked: "2025-09-09" },
    { id: 63447, stage: "UC_CJOUU6", project: "CHANTANI", floor: "3", apt: "12", client: "ანა ჯავახიშვილი", manager: "მენეჯერი ე", booked: "2025-02-17" },
    { id: 63448, stage: "UC_5MVO1H", project: "HISNI", floor: "14", apt: "102", client: "ირაკლი მაისურაძე", manager: "მენეჯერი ა", booked: "2025-07-22" },
    { id: 63449, stage: "UC_VBOXJO", project: "HISNI", floor: "8", apt: "55", client: "ეკა ლომიძე", manager: "მენეჯერი ვ", booked: "2025-10-30", deadline: "2025-11-15" },
    { id: 71001, stage: "UC_CJOUU6", project: "HISNI", floor: "5", apt: "27", client: "ნინო ბერიძე", manager: "მენეჯერი ა", booked: shiftDay(today, -2), comment: "კლიენტი ითხოვს 10 დღეს", deadline: shiftDay(today, 8) },
    { id: 71002, stage: "UC_5MVO1H", project: "GARDANI", floor: "3", apt: "11", client: "გიორგი კაპანაძე", manager: "მენეჯერი გ", booked: shiftDay(today, -7), deadline: shiftDay(today, 5) },
    { id: 71003, stage: "UC_VBOXJO", project: "SAKENI", floor: "1", apt: "4", client: "მარიამ წიკლაური", manager: "მენეჯერი ბ", booked: today, deadline: shiftDay(today, 7) },
    { id: 71011, stage: "UC_CJOUU6", project: "HISNI", floor: "10", apt: "64", client: "ლევან ხარაიშვილი", manager: "მენეჯერი ა", booked: shiftDay(today, -8), deadline: shiftDay(today, 1) },
    { id: 71012, stage: "UC_VBOXJO", project: "MATIANI", floor: "12", apt: "88", client: "თამარ გელაშვილი", manager: "მენეჯერი დ", booked: shiftDay(today, -21), path: [
      { stage: "UC_5MVO1H", at: at(shiftDay(today, -21)) },
      { stage: "UC_CJOUU6", at: at(shiftDay(today, -10)) },
      { stage: "UC_VBOXJO", at: at(shiftDay(today, -3)) },
    ] },
    { id: 71013, stage: "UC_5MVO1H", project: "CHANTANI", floor: "6", apt: "33", client: "სალომე მჭედლიძე", manager: "მენეჯერი ე", booked: shiftDay(today, -15) },
    { id: 71014, stage: "UC_CJOUU6", project: "HISNI", floor: "9", apt: "49", client: "დავით ნადირაძე", manager: "მენეჯერი ა", booked: shiftDay(today, -30), path: [
      { stage: "UC_71FU45", at: at(shiftDay(today, -40)) },
      { stage: "UC_CJOUU6", at: at(shiftDay(today, -30)) },
      { stage: "UC_71FU45", at: at(shiftDay(today, -20)) },
      { stage: "UC_CJOUU6", at: at(shiftDay(today, -2)) },
    ] },
    { id: 72001, stage: "WON", project: "HISNI", floor: "5", apt: "21", client: "ანა ჯავახიშვილი", manager: "მენეჯერი ა", booked: shiftDay(today, -20), path: [
      { stage: "UC_CJOUU6", at: at(shiftDay(today, -20)) },
      { stage: "UC_VBOXJO", at: at(shiftDay(today, -12)) },
      { stage: "WON", at: at(shiftDay(today, -6)) },
    ] },
    { id: 72002, stage: "1", project: "GARDANI", floor: "2", apt: "6", client: "ირაკლი მაისურაძე", manager: "მენეჯერი გ", booked: shiftDay(today, -12), path: [
      { stage: "UC_CJOUU6", at: at(shiftDay(today, -12)) },
      { stage: "1", at: at(shiftDay(today, -3)) },
    ] },
    { id: 72003, stage: "UC_71FU45", project: "SAKENI", floor: "8", apt: "40", client: "ეკა ლომიძე", manager: "მენეჯერი ბ", booked: shiftDay(today, -10), path: [
      { stage: "UC_VBOXJO", at: at(shiftDay(today, -10)) },
      { stage: "UC_71FU45", at: at(shiftDay(today, -4)) },
    ] },
    { id: 72004, stage: "51", project: "MATIANI", floor: "1", apt: "2", client: "ნინო ბერიძე", manager: "მენეჯერი დ", booked: shiftDay(today, -18), path: [
      { stage: "UC_5MVO1H", at: at(shiftDay(today, -18)) },
      { stage: "51", at: at(shiftDay(today, -9)) },
    ] },
  ];
  for (const item of fixtures) {
    const priceN = 98000;
    const sqm = 54;
    const path = item.path ?? [
      { stage: "UC_71FU45", at: at(shiftDay(item.booked, -3), 8) },
      { stage: item.stage, at: at(item.booked) },
    ];
    deals.push({
      id: item.id, title: `ჯავშანი #${item.id}`, category_id: 0, stage_id: item.stage, type_id: "SALE",
      source_id: "ვიზიტი ოფისში", source_name: "ვიზიტი ოფისში", channel: "ვებ-გვერდი", info_channel: "ვებ-გვერდი", project_raw: item.project,
      block: "1", floor: item.floor, apartment_no: item.apt, apartment: item.apt, apt_type: "2-საძინებლიანი",
      area: sqm, sq_m: sqm, price_sqm: Math.round(priceN / sqm), total_price: priceN, price: priceN, amount: priceN, currency: "USD",
      assigned_by_id: null, assigned_name: item.manager, contact_id: 8000 + item.id, contact_name: item.client,
      personal_id: `01001000${String(item.id).slice(-3)}`, commission: null, cancel_commission: null, cancel_penalty: null, cancel_type: null,
      product_type: "420", changed_deal_id: null, change_type: null, change_date: null,
      deal_type: item.stage === "WON" ? "sale" : "other",
      comments: null, utm_source: null, utm_campaign: null,
      date_create: path[0].at, date_modify: path[path.length - 1].at, closedate: null, closed: item.stage === "WON",
      contract_date: item.stage === "WON" ? shiftDay(today, -6) : null, contract_cancel_date: null,
      booked_at: at(item.booked), reservation_deadline: item.deadline ?? null, booking_comment: item.comment ?? null,
    });
    path.forEach((step, index) => history.push({ id: hid++, deal_id: item.id, stage_id: step.stage, type_id: index ? 2 : 1, created_time: step.at }));
  }

  // დახარვეზებული ხელშეკრულება: ოქტომბერი/ნოემბერი, ხელახალი შესვლა (94102) და დღეს დამატებული.
  const defectPath = (steps: { stage: string; at: string; type?: number }[]) => steps;
  const defects: { id: number; project: string; floor: string; apt: string; manager: string; source: string; amount: number; client: string; stage: string; typeId: string; dateCreate: string; moved?: string; path: { stage: string; at: string; type?: number }[] }[] = [
    {
      id: 94102, project: "HISNI", floor: "8", apt: "44", manager: "მენეჯერი ა", source: "ბროკერი", amount: 125000, client: "დემო კლიენტი დ1",
      stage: "UC_JZUOYF", typeId: "SALE", dateCreate: "2026-09-01T06:00:00.000Z", moved: "2026-10-02T10:00:00+04:00",
      path: defectPath([
        { stage: "UC_JZUOYF", at: "2026-10-02T06:00:00.000Z" },
        { stage: "UC_TDFF5K", at: "2026-10-20T06:00:00.000Z" },
        { stage: "UC_JZUOYF", at: "2026-11-18T07:30:00.000Z" },
      ]),
    },
    {
      id: 94110, project: "GARDANI", floor: "3", apt: "11", manager: "მენეჯერი გ", source: "ზარი", amount: 88000, client: "დემო კლიენტი დ2",
      stage: "UC_JZUOYF", typeId: "1", dateCreate: "2026-10-06T06:00:00.000Z",
      path: [{ stage: "UC_JZUOYF", at: "2026-10-06T06:00:00.000Z", type: 1 }],
    },
    {
      id: 94111, project: "SAKENI", floor: "6", apt: "20", manager: "მენეჯერი ბ", source: "ვიზიტი ოფისში", amount: 64000, client: "დემო კლიენტი დ3",
      stage: "UC_JZUOYF", typeId: "SALE", dateCreate: "2026-10-01T06:00:00.000Z",
      path: [],
    },
    {
      id: 94114, project: "HISNI", floor: "2", apt: "7", manager: "მენეჯერი ა", source: "ბროკერი", amount: 91000, client: "დემო კლიენტი დ4",
      stage: "UC_JZUOYF", typeId: "SALE", dateCreate: `${today}T06:00:00.000Z`,
      path: [{ stage: "UC_JZUOYF", at: `${today}T06:00:00.000Z` }],
    },
  ];
  for (const item of defects) {
    deals.push({
      id: item.id, title: `დახარვეზებული #${item.id}`, category_id: 0, stage_id: item.stage, type_id: item.typeId,
      source_id: item.source, source_name: item.source, channel: "ვებ-გვერდი", info_channel: "ვებ-გვერდი", project_raw: item.project,
      block: "1", floor: item.floor, apartment_no: item.apt, apartment: item.apt, apt_type: "2-საძინებლიანი",
      area: 54, sq_m: 54, price_sqm: Math.round(item.amount / 54), total_price: item.amount, price: item.amount, amount: item.amount, currency: "USD",
      assigned_by_id: null, assigned_name: item.manager, contact_id: 94000 + item.id, contact_name: item.client,
      personal_id: `01001941${String(item.id).slice(-2)}`, commission: null, cancel_commission: null, cancel_penalty: null, cancel_type: null,
      product_type: "420", changed_deal_id: null, change_type: null, change_date: null, deal_type: "sale",
      comments: null, utm_source: null, utm_campaign: null,
      date_create: item.dateCreate, date_modify: item.path.length ? item.path[item.path.length - 1].at : item.dateCreate, closedate: null, closed: false,
      contract_date: item.dateCreate.slice(0, 10), contract_cancel_date: null,
      moved_time: item.moved ?? null,
      raw: item.moved ? { MOVED_TIME: item.moved } : null,
    });
    item.path.forEach((step) => history.push({ id: hid++, deal_id: item.id, stage_id: step.stage, category_id: 0, type_id: step.type ?? 2, created_time: step.at }));
  }
  return {
    deals, stages, history, products, holidays: [], tasks, syncedAt: new Date(now).toISOString(),
    fieldMap: [
      { key: "project", field_code: "UF_CRM_DEMO_1", label_ka: "პროექტი" },
      { key: "channel", field_code: "UF_CRM_DEMO_2", label_ka: "რა არხით გაიგო ინფორმაცია" },
      { key: "info_channel", field_code: "UF_CRM_DEMO_2", label_ka: "რა არხით გაიგო ინფორმაცია" },
      { key: "personal_id", field_code: "UF_CRM_DEMO_3", label_ka: "პირადი ნომერი/საიდენტიფიკაციო" },
      { key: "commission", field_code: "UF_CRM_DEMO_4", label_ka: "საკომისიო" },
      { key: "changed_deal_id", field_code: "UF_CRM_DEMO_5", label_ka: "changed Deal" },
      { key: "change_type", field_code: "UF_CRM_DEMO_6", label_ka: "ცვლილების ტიპი" },
      { key: "apartment", field_code: "UF_CRM_DEMO_7", label_ka: "ბინის №" },
      { key: "sq_m", field_code: "UF_CRM_DEMO_8", label_ka: "ფართი (მ²)" },
      { key: "price", field_code: "UF_CRM_DEMO_9", label_ka: "ბინის ღირებულება" },
    ],
    settings: {
      work_schedule: { days: [1, 2, 3, 4, 5], start: "10:00", end: "18:00", tz_offset_min: 240 },
      cycle_start_group: "active",
      sync: { categories: [0, 3, 4], since: "2026-01-01" },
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

const allReports = [...REPORT_KEYS];
const businessModules = MODULE_KEYS.filter((key) => key !== "admin");

export const demoUsers: AdminUser[] = [
  { id: "u0", email: "g.dvali@biograpi.ge", full_name: "G.dvali", role: "super_admin", modules: [...MODULE_KEYS], reports: allReports, project_scope: [], can_export: true, can_view_pii: true, active: true, last_sign_in_at: new Date().toISOString(), confirmed_at: "2026-12-01" },
  { id: "u1", email: "admin@biograpi.ge", full_name: "ადმინისტრატორი", role: "super_admin", modules: [...MODULE_KEYS], reports: allReports, project_scope: [], can_export: true, can_view_pii: true, active: true, last_sign_in_at: new Date().toISOString(), confirmed_at: "2026-12-01" },
  { id: "u2", email: "sales.head@biograpi.ge", full_name: "გაყიდვების ხელმძღვანელი", role: "department_head", modules: ["sales", "marketing"], reports: ["overview", "sales_report", "cancellations_report", "funnel", "lead_cycle", "deals", "booking_sla", "digital_sales"], project_scope: ["HISNI", "GARDANI"], can_export: true, can_view_pii: true, active: true, last_sign_in_at: "2026-12-05T09:12:00Z", confirmed_at: "2026-12-02" },
  { id: "u3", email: "marketing@biograpi.ge", full_name: "მარკეტინგი", role: "viewer", modules: ["marketing"], reports: ["digital_sales"], project_scope: [], can_export: false, can_view_pii: false, active: true, invited_at: "2026-12-06T10:00:00Z" },
  { id: "u4", email: "executive@biograpi.ge", full_name: "აღმასრულებელი", role: "executive", modules: [...businessModules], reports: allReports, project_scope: [], can_export: true, can_view_pii: false, active: true, last_sign_in_at: "2026-12-10T08:00:00Z", confirmed_at: "2026-12-01" },
  { id: "u5", email: "viewer@biograpi.ge", full_name: "დამკვირვებელი", role: "viewer", modules: ["sales", "marketing"], reports: ["overview", "sales_report", "cancellations_report", "apartment_changes_report", "deals", "digital_sales"], project_scope: ["SAKENI"], can_export: false, can_view_pii: false, active: true, confirmed_at: "2026-12-04" },
];
