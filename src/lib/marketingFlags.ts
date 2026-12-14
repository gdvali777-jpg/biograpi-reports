// სტატუსის ფლაგები. grp='waitlist' მარტო საკმარისი არ არის — 28 და 45 grp='lead'-ია.
// Digital Sales-ის is_junk ამ ფაილით არ იცვლება.

export const SOLD_STAGE_IDS = ["UC_JZUOYF", "UC_TDFF5K", "UC_41XZPE", "WON"] as const;
export const BOOKED_STAGE_IDS = ["UC_5MVO1H", "UC_CJOUU6", "UC_VBOXJO"] as const;
export const CANCELLED_STAGE_IDS = ["30", "31", "19"] as const;
export const TRASH_STAGE_ID = "21";

/** Pipeline 0-ის მომლოდინე ეტაპები, 28 და 45-ის ჩათვლით. */
export const WAITLIST_STAGE_IDS = [
  "22", "23", "28", "29", "32", "34", "35", "36", "38", "39", "40",
  "42", "43", "44", "45", "47", "48", "49", "50", "51", "52",
] as const;

/** ტიპოები: მომლოდინე, მომლოდნიეთა (28), მომლდოინეთა (45). */
export const WAITLIST_NAME = /მომლოდ|მომლდოინ|მომლოდნიეთა/;

const SOLD = new Set<string>(SOLD_STAGE_IDS);
const BOOKED = new Set<string>(BOOKED_STAGE_IDS);
const CANCELLED = new Set<string>(CANCELLED_STAGE_IDS);
const WAITLIST = new Set<string>(WAITLIST_STAGE_IDS);

export type StageFacts = {
  stageId?: string | null;
  stageName?: string | null;
  semantics?: string | null;
  grp?: string | null;
};

export type StageFlagSet = {
  is_sold: boolean;
  is_lost: boolean;
  is_waitlist: boolean;
  is_cancelled: boolean;
  is_trash: boolean;
  is_currently_booked: boolean;
};

export function isWaitlistStage(stageId: string | null | undefined, stageName?: string | null): boolean {
  const id = (stageId ?? "").trim();
  if (WAITLIST.has(id)) return true;
  return WAITLIST_NAME.test(stageName ?? "");
}

export function isCancelledStage(stageId: string | null | undefined): boolean {
  return CANCELLED.has((stageId ?? "").trim());
}

export function isTrashStage(stageId: string | null | undefined): boolean {
  return (stageId ?? "").trim() === TRASH_STAGE_ID;
}

function isFailure(facts: StageFacts): boolean {
  const id = (facts.stageId ?? "").trim();
  const name = (facts.stageName ?? "").trim();
  const semantics = (facts.semantics ?? "").trim();
  const grp = (facts.grp ?? "").trim();
  if (/(^|:)LOSE$/.test(id)) return true;
  if (grp === "lost") return true;
  if (semantics === "F" || semantics === "failure" || semantics === "apology") return true;
  if (/^trash$/i.test(name)) return true;
  return false;
}

/** is_lost-იდან გამოდის waitlist, გაუქმება, გაყიდვა და მიმდინარე ჯავშანი. LOSE რჩება. Trash რჩება. */
export function stageFlags(facts: StageFacts): StageFlagSet {
  const id = (facts.stageId ?? "").trim();
  const is_sold = SOLD.has(id);
  const is_currently_booked = BOOKED.has(id);
  const is_waitlist = isWaitlistStage(id, facts.stageName);
  const is_cancelled = isCancelledStage(id);
  const is_trash = isTrashStage(id);
  const is_lost = id !== ""
    && !is_waitlist
    && !is_cancelled
    && !is_sold
    && !is_currently_booked
    && isFailure(facts);
  return { is_sold, is_lost, is_waitlist, is_cancelled, is_trash, is_currently_booked };
}
