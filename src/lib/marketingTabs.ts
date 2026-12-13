/** ჩანართის სახელები ერთ ადგილასაა, რომ ენა ერთი ჩანაცვლებით შეიცვალოს. */
export const ANALYTICS_TABS = [
  ["overview", "მიმოხილვა"],
  ["channels", "არხები"],
  ["funnel", "ძაბრი"],
  ["products", "პროექტები"],
  ["refusal", "უარის ანალიზი"],
  ["lifecycle", "ციკლი"],
  ["demographics", "დემოგრაფია"],
  ["cost", "ხარჯი/შემოსავალი"],
  ["external", "გარე ფაქტორები"],
  ["faq", "შეკითხვები"],
] as const;

export type AnalyticsTab = (typeof ANALYTICS_TABS)[number][0];

export const SOON_ANALYTICS_TABS = new Set<AnalyticsTab>(["cost", "external", "faq"]);

export const SOON_COPY: Record<"cost" | "external" | "faq", { title: string; text: string }> = {
  cost: { title: "ხარჯი და შემოსავალი", text: "სარეკლამო ხარჯი, CPL და ROAS ჯერ არ არის დაკავშირებული. ამ ჩანართზე ციფრებს არ ვაჩვენებთ." },
  external: { title: "გარე ფაქტორები", text: "ბაზარი, იპოთეკა და ინფლაცია ჯერ არ არის დაკავშირებული. ციფრებს არ ვაჩვენებთ." },
  faq: { title: "შეკითხვები", text: "ზარების თემები და წინააღმდეგობები ჯერ არ არის დაკავშირებული. ციფრებს არ ვაჩვენებთ." },
};
