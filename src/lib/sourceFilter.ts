/** წყაროს ფილტრი — მხოლოდ `deals.source_name`. არხი (`channel` / `info_channel`) აქ არ შედის. */

export const UNSPECIFIED_SOURCE = "(არ არის მითითებული)";

export type SourceOption = { key: string; count: number };

/** `NULL`, `""` და მხოლოდ ჰარეთესები ერთ ვარიანტად იკეცება. უცნობი SOURCE_ID რჩება საკუთარ ვარიანტად. */
export function sourceKey(sourceName: string | null | undefined): string {
  return (sourceName ?? "").trim() || UNSPECIFIED_SOURCE;
}

/** ცარიელი არჩევანი = ყველა წყარო. არაცარიელი = OR (`sourceKey IN selected`). */
export function matchesSource(key: string, selected: readonly string[]): boolean {
  return selected.length === 0 || selected.includes(key);
}

export function filterDealsBySource<T extends { source_name: string | null | undefined }>(
  deals: readonly T[],
  selected: readonly string[],
): T[] {
  if (selected.length === 0) return [...deals];
  const allow = new Set(selected);
  return deals.filter((deal) => allow.has(sourceKey(deal.source_name)));
}

/** სახელიანი წყაროები ანბანურად; „(არ არის მითითებული)“ სიის ბოლოში. */
export function listSourceOptions(deals: readonly { source_name: string | null | undefined }[]): SourceOption[] {
  const counts = new Map<string, number>();
  for (const deal of deals) {
    const key = sourceKey(deal.source_name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const named: SourceOption[] = [];
  let unspecified: SourceOption | null = null;
  for (const [key, count] of counts) {
    if (key === UNSPECIFIED_SOURCE) unspecified = { key, count };
    else named.push({ key, count });
  }
  named.sort((a, b) => a.key.localeCompare(b.key, "ka"));
  return unspecified ? [...named, unspecified] : named;
}

export type SourceScopedDeal = {
  source_name: string | null | undefined;
  project?: string | null;
  manager?: string | null;
  day?: string | null;
  stage?: string | null;
  channel?: string | null;
};

/** პროექტი / მენეჯერი / თარიღი / ეტაპი / არხი AND-დება წყაროს OR-თან. არხი წყაროს გასაღები არ არის. */
export type SourceNarrowing = {
  project?: string;
  manager?: string;
  channel?: string;
  from?: string;
  to?: string;
  stage?: string;
  sources?: readonly string[];
};

export function applyDealNarrowing<T extends SourceScopedDeal>(deals: readonly T[], filters: SourceNarrowing = {}): T[] {
  return deals.filter((deal) => {
    if (filters.project && deal.project !== filters.project) return false;
    if (filters.manager && deal.manager !== filters.manager) return false;
    if (filters.channel && deal.channel !== filters.channel) return false;
    if (filters.stage && deal.stage !== filters.stage) return false;
    if (filters.from || filters.to) {
      if (!deal.day) return false;
      if (filters.from && deal.day < filters.from) return false;
      if (filters.to && deal.day > filters.to) return false;
    }
    return matchesSource(sourceKey(deal.source_name), filters.sources ?? []);
  });
}

export function isExactAllSelection(draft: readonly string[], optionKeys: readonly string[]): boolean {
  if (optionKeys.length === 0 || draft.length !== optionKeys.length) return false;
  const picked = new Set(draft);
  return optionKeys.every((key) => picked.has(key));
}

/**
 * დადასტურებული არჩევანი. ყველა ვარიანტის მონიშვნა ცარიელ არჩევანად ინახება —
 * ცარიელი და „ყველა“ ერთი და იგივე დაუფილტრავი მდგომარეობაა.
 */
export function commitSourceSelection(draft: readonly string[], optionKeys: readonly string[]): string[] {
  if (draft.length === 0 || isExactAllSelection(draft, optionKeys)) return [];
  const picked = new Set(draft);
  const known = optionKeys.filter((key) => picked.has(key));
  const extra = draft.filter((key) => !optionKeys.includes(key));
  return [...known, ...extra];
}

export function sourceTriggerLabel(selected: readonly string[]): string {
  if (selected.length === 0) return "წყარო: ყველა";
  if (selected.length === 1) return `წყარო: ${selected[0]}`;
  return "წყარო";
}

export function sourceApplyLabel(draft: readonly string[], optionKeys: readonly string[]): string {
  if (draft.length === 0 || isExactAllSelection(draft, optionKeys)) return "გამოყენება — ყველა";
  return `გამოყენება (${draft.length})`;
}
