import { attributePlatform, isDigitalSource, isExcludedSource } from "./marketingChannels";
import { emptyMarketingDeal, type MarketingDateMode, type MarketingDeal } from "./marketingDeals";
import { stageFlags } from "./marketingFlags";

type Seed = {
  id: number;
  created: string;
  stage: string;
  name?: string;
  semantics?: string;
  grp?: string;
  project: string;
  contract?: string | null;
  price?: number | null;
  source: string;
  sourceName?: string;
  typeId?: string | null;
  info?: string | null;
  method?: string;
  citizenship?: string | null;
  country?: string | null;
  bookedAt?: string | null;
  forceBooked?: boolean;
  metaLead?: string | null;
  gclid?: string | null;
  gbraid?: string | null;
  metaCampaign?: string | null;
  metaAdset?: string | null;
  metaAd?: string | null;
};

function make(seed: Seed): MarketingDeal {
  const flags = stageFlags({
    stageId: seed.stage,
    stageName: seed.name,
    semantics: seed.semantics,
    grp: seed.grp,
  });
  const method = seed.method ?? "source";
  const platform = attributePlatform({
    method,
    sourceId: seed.source,
    sourceName: seed.sourceName,
    typeId: seed.typeId,
    infoChannel: seed.info,
  });
  const booked = flags.is_sold || flags.is_currently_booked || seed.forceBooked === true || !!seed.bookedAt;
  return emptyMarketingDeal(seed.id, {
    date_create_tbilisi: seed.created,
    stage_id: seed.stage,
    project_raw: seed.project,
    contract_date: seed.contract ?? null,
    price: seed.price ?? null,
    source_id: seed.source,
    source_name: seed.sourceName ?? null,
    info_channel: seed.info ?? null,
    attr_method: method,
    attr_platform: platform,
    is_sold: flags.is_sold,
    is_booked: booked,
    is_currently_booked: flags.is_currently_booked,
    booked_at: seed.bookedAt ?? (booked ? `${seed.created}T10:00:00Z` : null),
    is_lost: flags.is_lost,
    is_waitlist: flags.is_waitlist,
    is_cancelled: flags.is_cancelled,
    is_trash: flags.is_trash,
    is_digital: isDigitalSource(seed.source, seed.info ?? null),
    is_excluded: isExcludedSource(seed.source, seed.info ?? null),
    demo_citizenship: seed.citizenship ?? null,
    demo_country: seed.country ?? null,
    meta_lead_id: seed.metaLead ?? null,
    gclid: seed.gclid ?? null,
    gbraid: seed.gbraid ?? null,
    meta_campaign_id: seed.metaCampaign ?? null,
    meta_adset_id: seed.metaAdset ?? null,
    meta_ad_id: seed.metaAd ?? null,
  });
}

const lost = (stage: string, name: string): Pick<Seed, "stage" | "name" | "semantics"> => ({ stage, name, semantics: "F" });

const SEEDS: Seed[] = [
  { id: 1, created: "2026-12-01", stage: "NEW", project: "SAKENI", source: "UC_N44GW4", sourceName: "Fb leads", info: "FB", citizenship: "Georgia", country: "538", metaLead: "l:12021098765432109876543210987654321098765", metaCampaign: "120210555666777888999000111222333444", metaAdset: "120210555666777888999000111223333445", metaAd: "120210555666777888999000111224333446" },
  { id: 2, created: "2026-12-02", stage: "UC_5MVO1H", name: "ბინის დაჯავშნა", project: "SAKENI", source: "UC_N44GW4", sourceName: "Fb leads", info: "FB", bookedAt: "2026-12-05T08:00:00Z", citizenship: "GE", country: "538" },
  { id: 3, created: "2026-12-03", stage: "WON", name: "დასრულება", semantics: "S", project: "HISNI", source: "UC_N44GW4", sourceName: "Fb leads", contract: "2026-12-18", price: 98000, citizenship: "საქართველი", country: "538" },
  { id: 4, created: "2026-12-04", ...lost("1", "ფასი"), project: "GARDANI", source: "WEBFORM", sourceName: "CRM ფორმა", info: "ვებ-გვერდი", citizenship: "France", country: "561" },
  { id: 5, created: "2026-12-04", stage: "NEW", project: "HISNI", source: "CALLBACK", sourceName: "უკუკავშირი", info: "FB", citizenship: "Israel", country: "544" },
  { id: 6, created: "2026-12-06", stage: "WON", name: "დასრულება", semantics: "S", project: "MOZAIKA", source: "CALLBACK", sourceName: "უკუკავშირი", contract: "2026-12-09", price: 64000, bookedAt: "2026-12-07T08:00:00Z", citizenship: "India", country: "565" },
  { id: 7, created: "2026-12-07", stage: "NEW", project: "BARE", source: "21", sourceName: "WhatsApp", citizenship: ".", country: null },
  { id: 8, created: "2026-12-08", stage: "UC_JZUOYF", name: "დასრულება", semantics: "S", project: "DAIRA", source: "21", sourceName: "WhatsApp", contract: "2026-12-20", price: 72000, citizenship: "g", country: "540" },
  { id: 9, created: "2026-12-08", stage: "WON", name: "დასრულება", semantics: "S", project: "SAKENI", source: "15", sourceName: "საბროკერო კომპანია", contract: "2026-12-12", price: 110000, citizenship: "RUSSIA", country: "540" },
  { id: 10, created: "2026-12-09", ...lost("26", "ამ ეტაპზე თავს იკავებს"), project: "HISNI", source: "UC_28GHC5", sourceName: "ბროკერი", citizenship: "jhv" },
  { id: 11, created: "2026-12-10", stage: "UC_5MVO1H", name: "ბინის დაჯავშნა", project: "GARDANI", source: "UC_639V7Z", sourceName: "მობინადრის რეფერალი", bookedAt: "2026-12-14T08:00:00Z", citizenship: "ისრაელი", country: "544" },
  { id: 12, created: "2026-12-11", stage: "NEW", project: "MATIANI", source: "1", sourceName: "ვიზიტი ოფისში", info: "ოფისი", citizenship: null, country: "538" },
  { id: 13, created: "2026-12-11", stage: "NEW", project: "SAKENI", source: "14", sourceName: "Solo გადმომისამართება", info: "Solo", citizenship: "საფრანგეთი" },
  { id: 14, created: "2026-12-13", stage: "NEW", project: "HISNI", source: "RC_GENERATOR", sourceName: "გაყიდვების გენერატორი", citizenship: "ინდოეთი" },
  { id: 15, created: "2026-12-14", stage: "WON", name: "დასრულება", semantics: "S", project: "GARDANI", source: "UC_HCPVXX", sourceName: "არსებული კლიენტი", contract: "2026-12-16", price: 54000, citizenship: "დიდი ბრიტანეთი/ რუსეთი", country: "999" },
  { id: 16, created: "2026-12-15", stage: "NEW", project: "BARE", source: "CALL", sourceName: "ზარი", info: "ზარი", citizenship: "ჰგ" },
  { id: 17, created: "2026-12-15", stage: "NEW", project: "DAIRA", source: "CALL", sourceName: "ზარი", info: "Solo", citizenship: "დასადსასდ" },
  { id: 18, created: "2026-12-16", stage: "NEW", project: "MOZAIKA", source: "WEBFORM", sourceName: "Google", method: "google_click", citizenship: "Ukraine", gclid: "CjwKCAiA0suLBhBhEiwA7pN1qQ8kexampleGclidValueThatIsVeryLong1234567890abcd", gbraid: "0AAAAA-gbraid-very-long-identifier-9876543210abcdefGHIJKLMNOP" },
  { id: 19, created: "2026-12-18", stage: "28", name: "მომლოდნიეთა სია პენტ ჰაუსი საკენი", semantics: "F", grp: "lead", project: "SAKENI", source: "UC_N44GW4", sourceName: "Fb leads", citizenship: "GEO" },
  { id: 20, created: "2026-12-20", stage: "45", name: "1824 - ის მომლდოინეთა სია", semantics: "F", grp: "lead", project: "HISNI", source: "21", sourceName: "WhatsApp" },
  { id: 21, created: "2026-12-21", stage: "30", name: "ხელშეკრულების გაუქმება", semantics: "F", project: "GARDANI", source: "15", sourceName: "საბროკერო კომპანია", contract: "2026-11-02", citizenship: "Italy" },
  { id: 22, created: "2026-12-22", stage: "19", name: "დაიჯანკა After Sale -დან", semantics: "F", project: "BARE", source: "WEBFORM", sourceName: "CRM ფორმა" },
  { id: 23, created: "2026-12-22", ...lost("21", "Trash"), project: "DAIRA", source: "UC_N44GW4", sourceName: "Fb leads", citizenship: null },
  { id: 24, created: "2026-12-23", stage: "LOSE", name: "კარგი ლიდი", semantics: "failure", project: "MATIANI", source: "CALL", sourceName: "ზარი" },
  { id: 25, created: "2026-12-28", stage: "NEW", project: "SAKENI", source: "STORE", sourceName: "ინტერნეტ-მაღაზია" },
  { id: 26, created: "2026-12-02", stage: "NEW", project: "HISNI", source: "CALL", sourceName: "ზარი", typeId: "REPEAT_SALE", citizenship: "azerbaijan" },
  { id: 27, created: "2026-11-03", stage: "WON", name: "დასრულება", semantics: "S", project: "SAKENI", source: "15", sourceName: "საბროკერო კომპანია", contract: "2026-11-20", price: 88000, citizenship: "საქართველო", country: "538" },
  { id: 28, created: "2026-11-05", ...lost("1", "ფასი"), project: "HISNI", source: "UC_N44GW4", sourceName: "Fb leads" },
  { id: 29, created: "2026-11-08", stage: "NEW", project: "GARDANI", source: "CALLBACK", sourceName: "უკუკავშირი" },
  { id: 30, created: "2026-11-12", stage: "28", name: "მომლოდნიეთა სია პენტ ჰაუსი საკენი", semantics: "F", grp: "lead", project: "SAKENI", source: "WEBFORM", sourceName: "CRM ფორმა" },
  { id: 31, created: "2026-11-18", stage: "UC_5MVO1H", name: "ბინის დაჯავშნა", project: "MOZAIKA", source: "21", sourceName: "WhatsApp", bookedAt: "2026-11-20T08:00:00Z" },
  { id: 32, created: "2026-11-22", ...lost("21", "Trash"), project: "BARE", source: "CALL", sourceName: "ზარი" },
  { id: 33, created: "2026-10-04", stage: "WON", name: "დასრულება", semantics: "S", project: "SAKENI", source: "15", sourceName: "საბროკერო კომპანია", contract: "2026-12-02", price: 80000, citizenship: "Georgia", country: "538" },
  { id: 34, created: "2026-12-09", stage: "NEW", project: "HISNI", source: "CALLBACK", sourceName: "უკუკავშირი", method: "meta_uf", info: "FB", citizenship: "Israel" },
];

const DEMO = SEEDS.map(make);

export function demoMarketingDeals(from: string, to: string, mode: MarketingDateMode): MarketingDeal[] {
  return DEMO.filter((deal) => {
    const day = mode === "contract" ? deal.contract_date : deal.date_create_tbilisi;
    return !!day && day >= from && day <= to;
  });
}
