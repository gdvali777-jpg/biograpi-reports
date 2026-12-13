import { MODULES } from "./types";

export const SOON_BADGE = "მალე დაემატება";

/** რა გამოჩნდება მოდულში, როცა ის ჯერ ცარიელია. */
const SOON_DESCRIPTION: Record<string, string> = {
  operations: "აქ გამოჩნდება ობიექტების მიმდინარეობა, ვადები და სამუშაო პროცესების სტატუსი.",
  marketing: "აქ გამოჩნდება კამპანიების შედეგები, არხები და ლიდების ხარისხი.",
  finance: "აქ გამოჩნდება შემოსავლები, გადახდები და პროექტების ფინანსური მაჩვენებლები.",
};

export const SOON_MODULE_KEYS = ["operations", "marketing", "finance"] as const;

export function soonModule(key: string): { title: string; description: string; badge: string } | null {
  const description = SOON_DESCRIPTION[key];
  const mod = MODULES.find((item) => item.key === key);
  if (!description || !mod) return null;
  return { title: mod.name, description, badge: SOON_BADGE };
}
