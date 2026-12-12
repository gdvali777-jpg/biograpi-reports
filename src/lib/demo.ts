// სადემონსტრაციო (გამოგონილი) მონაცემები — Supabase-ის დაკავშირებამდე ინტერფეისის სანახავად.
// რეალური კლიენტები/თანამშრომლები აქ არ არის.
import { REPORT_KEYS, MODULE_KEYS } from "./domain";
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
  { id: "UC_DEFECT", name: "დახარვეზებული ხელშეკრულება", sort: 105, semantics: "P", grp: "contracted" },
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
      deal_type: (["UC_TDFF5K", "UC_41XZPE", "UC_DEFECT", "WON"].includes(stage_id) ? "sale" : "other") as DealType,
      comments: r() < 0.3 ? pick(r, ["დაინტერესებულია ზედა სართულით", "სურს განვადება 24 თვით", "ხედი ქალაქზე", "მეორედ მოვა ოფისში"]) : null,
      utm_source: null, utm_campaign: null,
      date_create: new Date(created).toISOString(), date_modify: new Date(t).toISOString(), closedate: null, closed: stage_id === "WON",
      contract_date: ["UC_TDFF5K", "UC_41XZPE", "UC_DEFECT", "WON"].includes(stage_id)
        ? new Date(times[path.findIndex((x) => ["UC_TDFF5K", "UC_41XZPE", "UC_DEFECT", "WON"].includes(x))] + 4 * 3600e3).toISOString().slice(0, 10) : null,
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
  return {
    deals, stages, history, products, holidays: [], tasks,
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
  { id: "u2", email: "sales.head@biograpi.ge", full_name: "გაყიდვების ხელმძღვანელი", role: "department_head", modules: ["sales"], reports: ["overview", "sales_report", "cancellations_report", "funnel", "lead_cycle", "deals"], project_scope: ["HISNI", "GARDANI"], can_export: true, can_view_pii: true, active: true, last_sign_in_at: "2026-12-05T09:12:00Z", confirmed_at: "2026-12-02" },
  { id: "u3", email: "marketing@biograpi.ge", full_name: "მარკეტინგი", role: "viewer", modules: ["marketing"], reports: [], project_scope: [], can_export: false, can_view_pii: false, active: true, invited_at: "2026-12-06T10:00:00Z" },
  { id: "u4", email: "executive@biograpi.ge", full_name: "აღმასრულებელი", role: "executive", modules: [...businessModules], reports: allReports, project_scope: [], can_export: true, can_view_pii: false, active: true, last_sign_in_at: "2026-12-10T08:00:00Z", confirmed_at: "2026-12-01" },
  { id: "u5", email: "viewer@biograpi.ge", full_name: "დამკვირვებელი", role: "viewer", modules: ["sales"], reports: ["overview", "sales_report", "cancellations_report", "apartment_changes_report", "deals"], project_scope: ["SAKENI"], can_export: false, can_view_pii: false, active: true, confirmed_at: "2026-12-04" },
];
