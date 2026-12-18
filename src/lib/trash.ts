// Trash (Bitrix ეტაპი 21, გაყიდვების მილსადენი). GD 18.12.2026:
// Trash-ში მყოფი გარიგება ლიდად ითვლება, მაგრამ D / F / H-ში და „ოდესმე აქტიური / დაჯავშნილი“ მაჩვენებლებში — აღარ.
// მაგ. 94579: 07.12 NEW → აქტიური → ჯავშანი → 9 წუთში Trash — ჯავშნად არ უნდა ჩანდეს.
// გაყინულ თვეში ეტაპი = გაყინვის მომენტის ეტაპი (junk_stage / stage_id_at_cutoff), ღია თვეში — მიმდინარე.
export const TRASH_STAGE_ID = "21";

export function isTrashStage(stage: string | null | undefined): boolean {
  return String(stage ?? "").trim() === TRASH_STAGE_ID;
}
