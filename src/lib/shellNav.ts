/** მობილური მენიუ ირთვება იმავე ზღვარზე, რაც სტილებშია (`max-width: 860px`). */
export const MOBILE_NAV_MAX_PX = 860;
export const MOBILE_NAV_QUERY = `(max-width: ${MOBILE_NAV_MAX_PX}px)`;

export function isNarrowViewport(width: number): boolean {
  return width <= MOBILE_NAV_MAX_PX;
}

/** დესკტოპზე რჩება შეკეცვა; მობილურზე მხოლოდ დროუერის ღია/დახურული კლასი. */
export function shellClassName(state: { collapsed: boolean; narrow: boolean; navOpen: boolean }): string {
  const names = ["shell"];
  if (!state.narrow && state.collapsed) names.push("collapsed");
  if (state.narrow && state.navOpen) names.push("nav-open");
  return names.join(" ");
}

/** ნავიგაცია და დახურვა ხურავს დროუერს; ღილაკი კი მდგომარეობას აბრუნებს. */
export function nextNavOpen(open: boolean, action: "toggle" | "close" | "navigate"): boolean {
  return action === "toggle" ? !open : false;
}
