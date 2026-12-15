// არხის ერთი რუკა. SQL-ის marketing_source_channel / marketing_classify_platform იგივე წესია.
// digital_sales_class_source-ის TS ასლი classifySource-ია — is_digital აქედან მოდის.
// is_excluded მხოლოდ source_id = '14'.

import { classifySource } from "./digitalSales";

export type ChannelGroup = "digital" | "offline" | "solo" | "broker" | "referral" | "existing_client" | "other" | "unknown";

export type ChannelKey =
  | "meta"
  | "google"
  | "tiktok"
  | "messenger"
  | "whatsapp"
  | "website"
  | "organic"
  | "phone"
  | "offline"
  | "solo"
  | "broker"
  | "referral"
  | "existing_client"
  | "other"
  | "unknown";

export const CHANNEL_ORDER: ChannelKey[] = [
  "meta", "google", "tiktok", "messenger", "whatsapp", "website", "organic",
  "phone", "offline", "solo", "broker", "referral", "existing_client", "other", "unknown",
];

export const CHANNEL_META: Record<ChannelKey, { label: string; group: ChannelGroup }> = {
  meta: { label: "Meta", group: "digital" },
  google: { label: "Google", group: "digital" },
  tiktok: { label: "TikTok", group: "digital" },
  messenger: { label: "Messenger (სოც. DM)", group: "digital" },
  whatsapp: { label: "WhatsApp", group: "digital" },
  website: { label: "ვებ-გვერდი", group: "digital" },
  organic: { label: "ორგანული / SEO", group: "digital" },
  phone: { label: "ზარი", group: "offline" },
  offline: { label: "ოფლაინი", group: "offline" },
  solo: { label: "Solo გადმომისამართება", group: "solo" },
  broker: { label: "ბროკერი", group: "broker" },
  referral: { label: "რეფერალი", group: "referral" },
  existing_client: { label: "არსებული კლიენტი", group: "existing_client" },
  other: { label: "სხვა", group: "other" },
  unknown: { label: "უცნობი", group: "unknown" },
};

export const GROUP_LABEL: Record<ChannelGroup, string> = {
  digital: "დიჯიტალი",
  offline: "ოფლაინი",
  solo: "Solo",
  broker: "ბროკერი",
  referral: "რეფერალი",
  existing_client: "არსებული კლიენტი",
  other: "სხვა",
  unknown: "უცნობი",
};

export const CHANNEL_COLOR: Record<string, string> = {
  meta: "#058a9c",
  google: "#c47c1a",
  tiktok: "#1a1120",
  messenger: "#7a5ea7",
  whatsapp: "#2e7d5e",
  website: "#416ec3",
  organic: "#8c9b48",
  phone: "#b63a32",
  offline: "#8c6a3d",
  solo: "#6a4a12",
  broker: "#204037",
  referral: "#e27050",
  existing_client: "#24427e",
  other: "#9a9083",
  unknown: "#c4bba6",
};

const META_SOURCES = new Set(["UC_M0XL7H", "23", "UC_N44GW4", "2|FBINSTAGRAMDIRECT"]);
const WEBSITE_SOURCES = new Set(["WEBFORM", "18", "5", "UC_H7GWVQ", "WEB_3D_TOUR", "20", "22", "17", "9", "10", "6", "CALLBACK", "24"]);

export function channelLabel(key: string | null | undefined): string {
  if (key && key in CHANNEL_META) return CHANNEL_META[key as ChannelKey].label;
  return key?.trim() || CHANNEL_META.unknown.label;
}

/** ცხრილის არხი. უცნობი კოდი ნედლად არ ჩანს. */
export function displayChannelLabel(key: string | null | undefined): string {
  if (key && key in CHANNEL_META) return CHANNEL_META[key as ChannelKey].label;
  return CHANNEL_META.unknown.label;
}

export function channelGroup(key: string | null | undefined): ChannelGroup {
  if (key && key in CHANNEL_META) return CHANNEL_META[key as ChannelKey].group;
  return "unknown";
}

export function groupLabel(key: string | null | undefined): string {
  return GROUP_LABEL[channelGroup(key)];
}

/** UTM / source_name / info_channel ბლობი. `ვებ` აღარ ემთხვევა `გაყიდვების`-ს. */
export function classifyPlatform(blob: string | null | undefined): string {
  const raw = (blob ?? "").trim();
  if (!raw) return "other";
  const s = raw.toLowerCase();
  if (/facebook|instagram|\binsta\b|\bfb\b|\big\b|\bmeta\b/.test(s)) return "meta";
  if (/google|adwords|youtube|\bgads\b|\bgclid\b|\bgbraid\b/.test(s)) return "google";
  if (/tiktok|tik-tok/.test(s)) return "tiktok";
  if (/\borganic\b|\bseo\b/.test(s)) return "organic";
  if (/referr|partner|broker|ბროკერ|რეფერალ|რეკომენდ/.test(s)) return "referral";
  if (/phone|\bcall\b|ზარი|communiq|ქოლცენტრ/.test(s)) return "phone";
  if (/\bsolo\b/.test(s)) return "solo";
  if (/offline|billboard|\booh\b|ოფის|გარე რეკლამა/.test(s)) return "offline";
  if (/website|webform|\bweb\b|საიტ|\bdirect\b|respond|linkedin|jivo|ონლაინ მედია/.test(s)) return "website";
  if (/(^|[^ა-ჰ])ვებ($|[^ა-ჰ])|ვებ-გვერდი|ვებგვერდი|ვებსაიტ/.test(raw)) return "website";
  return "other";
}

/**
 * source → არხი. source 14 / 21 / broker / RC_GENERATOR ტიპზე წინ დგას.
 * REPEAT_SALE (type_id) დანარჩენ წყაროს არსებულ კლიენტად აქცევს.
 */
export function sourceChannel(
  sourceId: string | null | undefined,
  sourceName?: string | null,
  typeId?: string | null,
): string {
  const id = (sourceId ?? "").trim();
  const type = (typeId ?? "").trim().toUpperCase();
  if (id === "14") return "solo";
  if (id === "21") return "whatsapp";
  if (id === "15" || id === "UC_28GHC5") return "broker";
  if (id === "RC_GENERATOR") return "messenger";
  if (type === "REPEAT_SALE" || id === "UC_HCPVXX" || id === "STORE") return "existing_client";
  if (META_SOURCES.has(id)) return "meta";
  if (WEBSITE_SOURCES.has(id)) return "website";
  if (id === "CALL") return "phone";
  if (id === "1" || id === "7") return "offline";
  return classifyPlatform(sourceName);
}

export function attributePlatform(input: {
  method?: string | null;
  sourceId?: string | null;
  sourceName?: string | null;
  typeId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  infoChannel?: string | null;
}): string {
  switch ((input.method ?? "").trim()) {
    case "meta_uf": return "meta";
    case "google_click": return "google";
    case "unknown": return "unknown";
    case "utm": return classifyPlatform([input.utmSource, input.utmMedium].filter(Boolean).join(" "));
    case "source": return sourceChannel(input.sourceId, input.sourceName, input.typeId);
    case "info_channel": return classifyPlatform(input.infoChannel);
    default: return "unknown";
  }
}

/** სახელით ან id-ით უკუკავშირი. ჯამის რიგი `isMarketingCallback`-ია (მხოლოდ source CALLBACK). */
export function isCallbackSource(sourceId: string | null | undefined, sourceName?: string | null): boolean {
  return (sourceId ?? "").trim() === "CALLBACK" || (sourceName ?? "").trim() === "უკუკავშირი";
}

export function isDigitalSource(sourceId: string | null | undefined, infoChannel?: string | null): boolean {
  return classifySource(sourceId, infoChannel) === "digital";
}

/** RPC is_excluded: მხოლოდ source_id = '14' (Solo). Digital Sales-ის excluded უფრო ფართოა. */
export function isExcludedSource(sourceId: string | null | undefined, _infoChannel?: string | null): boolean {
  return (sourceId ?? "").trim() === "14";
}
