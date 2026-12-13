import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESP_SORT,
  DEFAULT_SOURCE_SORT,
  RESP_DEFAULT_DIR,
  SOURCE_DEFAULT_DIR,
  type ColumnSort,
  type RespRow,
  type RespSortKey,
  type SortDir,
  type SourceRow,
  type SourceSortKey,
  sortResponsible,
  sortSources,
  toggleSort,
} from "./overviewSort";

const sources: SourceRow[] = [
  { source: "ინსტაგრამი", leads: 0, contracted: 0 },
  { source: "ზარი", leads: 10, contracted: 2 },
  { source: "ალბომი", leads: 0, contracted: 0 },
  { source: "ბანერი", leads: 8, contracted: 0 },
  { source: "ფეისბუქი", leads: 10, contracted: 4 },
  { source: "ვებგვერდი", leads: 5, contracted: 5 },
  { source: "რეკომენდაცია", leads: 8, contracted: 2 },
  { source: "აგენტი", leads: 8, contracted: 2 },
];

const people: RespRow[] = [
  { name: "დავით", sold: 1, leads: 0, contracted: 0, lead: 200, cycle: 5 },
  { name: "ნინო", sold: 5, leads: 10, contracted: 4, lead: 100, cycle: 40 },
  { name: "ბექა", sold: 3, leads: 6, contracted: 0, lead: null, cycle: 80 },
  { name: "ელენე", sold: 1, leads: 4, contracted: 1, lead: 20, cycle: 10 },
  { name: "გიორგი", sold: 5, leads: 8, contracted: 2, lead: 50, cycle: null },
  { name: "ანა", sold: 3, leads: 6, contracted: 3, lead: 20, cycle: 10 },
];

const sourceKeys = ["source", "leads", "contracted", "conversion"] as const;
const respKeys = ["name", "sold", "leads", "conversion", "lead", "cycle"] as const;

describe("წყაროები — სორტირება", () => {
  it.each([
    ["source", "asc", ["აგენტი", "ალბომი", "ბანერი", "ვებგვერდი", "ზარი", "ინსტაგრამი", "რეკომენდაცია", "ფეისბუქი"]],
    ["source", "desc", ["ფეისბუქი", "რეკომენდაცია", "ინსტაგრამი", "ზარი", "ვებგვერდი", "ბანერი", "ალბომი", "აგენტი"]],
    ["leads", "desc", ["ფეისბუქი", "ზარი", "აგენტი", "რეკომენდაცია", "ბანერი", "ვებგვერდი", "ალბომი", "ინსტაგრამი"]],
    ["leads", "asc", ["ალბომი", "ინსტაგრამი", "ვებგვერდი", "აგენტი", "რეკომენდაცია", "ბანერი", "ფეისბუქი", "ზარი"]],
    ["contracted", "desc", ["ვებგვერდი", "ფეისბუქი", "ზარი", "აგენტი", "რეკომენდაცია", "ბანერი", "ალბომი", "ინსტაგრამი"]],
    ["contracted", "asc", ["ბანერი", "ალბომი", "ინსტაგრამი", "ზარი", "აგენტი", "რეკომენდაცია", "ფეისბუქი", "ვებგვერდი"]],
    ["conversion", "desc", ["ვებგვერდი", "ფეისბუქი", "აგენტი", "რეკომენდაცია", "ზარი", "ბანერი", "ალბომი", "ინსტაგრამი"]],
    ["conversion", "asc", ["ბანერი", "ზარი", "აგენტი", "რეკომენდაცია", "ფეისბუქი", "ვებგვერდი", "ალბომი", "ინსტაგრამი"]],
  ] as const)("%s %s", (key, dir, expected) => {
    expect(sortSources(sources, { key, dir }).map((row) => row.source)).toEqual(expected);
  });

  it("0 ლიდის კონვერსია (null) ორივე მიმართულებაზე ბოლოშია, 0% კი რიცხვია", () => {
    const rows: SourceRow[] = [
      { source: "ცარიელი", leads: 0, contracted: 3 },
      { source: "ნული", leads: 4, contracted: 0 },
      { source: "ნახევარი", leads: 2, contracted: 1 },
    ];
    const names = (dir: SortDir) => sortSources(rows, { key: "conversion", dir }).map((row) => row.source);
    expect(names("asc")).toEqual(["ნული", "ნახევარი", "ცარიელი"]);
    expect(names("desc")).toEqual(["ნახევარი", "ნული", "ცარიელი"]);
  });

  it("ტოლი ლიდები იხსნება კონტრაქტის კლებადობით, შემდეგ წყაროს ანბანით", () => {
    const desc = sortSources(sources, { key: "leads", dir: "desc" }).map((row) => row.source);
    expect(desc.indexOf("ფეისბუქი")).toBeLessThan(desc.indexOf("ზარი"));
    expect(desc.indexOf("აგენტი")).toBeLessThan(desc.indexOf("რეკომენდაცია"));
    expect(desc.indexOf("რეკომენდაცია")).toBeLessThan(desc.indexOf("ბანერი"));
    const ka = ["აგენტი", "რეკომენდაცია"].sort((a, b) => a.localeCompare(b, "ka"));
    expect([desc[desc.indexOf("აგენტი")], desc[desc.indexOf("რეკომენდაცია")]]).toEqual(ka);
  });

  it("საწყისი რიგი ლიდების კლებადობაა", () => {
    expect(DEFAULT_SOURCE_SORT).toEqual({ key: "leads", dir: "desc" });
    expect(sortSources(sources, DEFAULT_SOURCE_SORT).map((row) => row.source)).toEqual(
      sortSources(sources, { key: "leads", dir: "desc" }).map((row) => row.source),
    );
  });
});

describe("პასუხისმგებელი პირები — სორტირება", () => {
  it.each([
    ["name", "asc", ["ანა", "ბექა", "გიორგი", "დავით", "ელენე", "ნინო"]],
    ["name", "desc", ["ნინო", "ელენე", "დავით", "გიორგი", "ბექა", "ანა"]],
    ["sold", "desc", ["ნინო", "გიორგი", "ანა", "ბექა", "ელენე", "დავით"]],
    ["sold", "asc", ["ელენე", "დავით", "ანა", "ბექა", "ნინო", "გიორგი"]],
    ["leads", "desc", ["ნინო", "გიორგი", "ანა", "ბექა", "ელენე", "დავით"]],
    ["leads", "asc", ["დავით", "ელენე", "ანა", "ბექა", "გიორგი", "ნინო"]],
    ["conversion", "desc", ["ანა", "ნინო", "გიორგი", "ელენე", "ბექა", "დავით"]],
    ["conversion", "asc", ["ბექა", "გიორგი", "ელენე", "ნინო", "ანა", "დავით"]],
    ["lead", "asc", ["ანა", "ელენე", "გიორგი", "ნინო", "დავით", "ბექა"]],
    ["lead", "desc", ["დავით", "ნინო", "გიორგი", "ანა", "ელენე", "ბექა"]],
    ["cycle", "asc", ["დავით", "ანა", "ელენე", "ნინო", "ბექა", "გიორგი"]],
    ["cycle", "desc", ["ბექა", "ნინო", "ანა", "ელენე", "დავით", "გიორგი"]],
  ] as const)("%s %s", (key, dir, expected) => {
    expect(sortResponsible(people, { key, dir }).map((row) => row.name)).toEqual(expected);
  });

  it("null კონვერსია, Lead Time და Cycle Time ორივე მიმართულებაზე ბოლოში რჩება", () => {
    for (const dir of ["asc", "desc"] as const) {
      const byConv = sortResponsible(people, { key: "conversion", dir });
      const byLead = sortResponsible(people, { key: "lead", dir });
      const byCycle = sortResponsible(people, { key: "cycle", dir });
      expect(byConv[byConv.length - 1]).toMatchObject({ name: "დავით", leads: 0 });
      expect(byLead[byLead.length - 1]).toMatchObject({ name: "ბექა", lead: null });
      expect(byCycle[byCycle.length - 1]).toMatchObject({ name: "გიორგი", cycle: null });
    }
  });

  it("0 წუთი null არ არის და სწრაფების თავში დგას", () => {
    const rows: RespRow[] = [
      { name: "ბ", sold: 1, leads: 1, contracted: 1, lead: 0, cycle: 0 },
      { name: "ა", sold: 1, leads: 1, contracted: 1, lead: null, cycle: null },
      { name: "გ", sold: 1, leads: 1, contracted: 1, lead: 5, cycle: 5 },
    ];
    expect(sortResponsible(rows, { key: "lead", dir: "asc" }).map((row) => row.name)).toEqual(["ბ", "გ", "ა"]);
    expect(sortResponsible(rows, { key: "lead", dir: "desc" }).map((row) => row.name)).toEqual(["გ", "ბ", "ა"]);
    expect(sortResponsible(rows, { key: "cycle", dir: "asc" }).map((row) => row.name)).toEqual(["ბ", "გ", "ა"]);
    expect(sortResponsible(rows, { key: "cycle", dir: "desc" }).map((row) => row.name)).toEqual(["გ", "ბ", "ა"]);
  });

  it("ტოლი გაყიდვები იხსნება ლიდების კლებადობით, შემდეგ სახელის ანბანით", () => {
    const desc = sortResponsible(people, { key: "sold", dir: "desc" }).map((row) => row.name);
    expect(desc.slice(0, 2)).toEqual(["ნინო", "გიორგი"]);
    expect(desc.slice(2, 4)).toEqual(["ანა", "ბექა"].sort((a, b) => a.localeCompare(b, "ka")));
  });

  it("საწყისი რიგი გაყიდვების კლებადობაა", () => {
    expect(DEFAULT_RESP_SORT).toEqual({ key: "sold", dir: "desc" });
    expect(sortResponsible(people, DEFAULT_RESP_SORT).map((row) => row.name)).toEqual(
      ["ნინო", "გიორგი", "ანა", "ბექა", "ელენე", "დავით"],
    );
  });

  it("ზედმეტ ველებს არ კარგავს", () => {
    const rows = [{ ...people[0], active: 4, booked: 2 }];
    expect(sortResponsible(rows, DEFAULT_RESP_SORT)[0]).toMatchObject({ name: "დავით", active: 4, booked: 2 });
  });
});

describe("მიმართულების გადართვა", () => {
  it("ახალი სვეტი თავის ნაგულისხმევ მიმართულებას იღებს, აქტიური კი ტრიალდება", () => {
    for (const key of sourceKeys) {
      const from: ColumnSort<SourceSortKey> = key === "leads"
        ? { key: "source", dir: "desc" }
        : { key: "leads", dir: "asc" };
      expect(toggleSort(from, key, SOURCE_DEFAULT_DIR)).toEqual({ key, dir: SOURCE_DEFAULT_DIR[key] });
      const flipped = toggleSort({ key, dir: SOURCE_DEFAULT_DIR[key] }, key, SOURCE_DEFAULT_DIR);
      expect(flipped).toEqual({ key, dir: SOURCE_DEFAULT_DIR[key] === "asc" ? "desc" : "asc" });
      expect(toggleSort(flipped, key, SOURCE_DEFAULT_DIR)).toEqual({ key, dir: SOURCE_DEFAULT_DIR[key] });
    }
    for (const key of respKeys) {
      const from: ColumnSort<RespSortKey> = key === "sold"
        ? { key: "name", dir: "desc" }
        : { key: "sold", dir: "asc" };
      expect(toggleSort(from, key, RESP_DEFAULT_DIR)).toEqual({ key, dir: RESP_DEFAULT_DIR[key] });
      const flipped = toggleSort({ key, dir: RESP_DEFAULT_DIR[key] }, key, RESP_DEFAULT_DIR);
      expect(flipped).toEqual({ key, dir: RESP_DEFAULT_DIR[key] === "asc" ? "desc" : "asc" });
    }
  });

  it("Lead Time და Cycle Time პირველ დაწკაპუნებაზე სწრაფიდან იწყება", () => {
    expect(RESP_DEFAULT_DIR.lead).toBe("asc");
    expect(RESP_DEFAULT_DIR.cycle).toBe("asc");
    expect(toggleSort(DEFAULT_RESP_SORT, "lead", RESP_DEFAULT_DIR)).toEqual({ key: "lead", dir: "asc" });
    expect(toggleSort(DEFAULT_RESP_SORT, "cycle", RESP_DEFAULT_DIR)).toEqual({ key: "cycle", dir: "asc" });
    expect(toggleSort({ key: "lead", dir: "asc" }, "lead", RESP_DEFAULT_DIR)).toEqual({ key: "lead", dir: "desc" });
  });

  it("შეყვანილ ობიექტს არ ცვლის", () => {
    const current: ColumnSort<SourceSortKey> = { key: "leads", dir: "desc" };
    const next = toggleSort(current, "source", SOURCE_DEFAULT_DIR);
    expect(current).toEqual({ key: "leads", dir: "desc" });
    expect(next).toEqual({ key: "source", dir: "asc" });
    expect(next).not.toBe(current);
  });
});

describe("უცვლელობა", () => {
  it("შეყვანილ მასივს და სტრიქონებს არ ცვლის", () => {
    const input = sources.map((row) => Object.freeze({ ...row }));
    const order = input.map((row) => row.source);
    Object.freeze(input);
    const sorted = sortSources(input, { key: "source", dir: "asc" });
    expect(input.map((row) => row.source)).toEqual(order);
    expect(sorted).not.toBe(input);
    expect(sorted.map((row) => row.source)).not.toEqual(order);

    const resp = people.map((row) => Object.freeze({ ...row }));
    const names = resp.map((row) => row.name);
    Object.freeze(resp);
    const sortedResp = sortResponsible(resp, { key: "name", dir: "asc" });
    expect(resp.map((row) => row.name)).toEqual(names);
    expect(sortedResp).not.toBe(resp);
    expect(sortedResp[0]).toBe(resp.find((row) => row.name === "ანა"));
  });

  it("სრულად ტოლი სტრიქონები თავდაპირველ რიგს ინარჩუნებს", () => {
    const a = { source: "ა", leads: 1, contracted: 1, id: 1 };
    const b = { source: "ა", leads: 1, contracted: 1, id: 2 };
    expect(sortSources([a, b], { key: "leads", dir: "desc" }).map((row) => row.id)).toEqual([1, 2]);
    expect(sortSources([b, a], { key: "conversion", dir: "asc" }).map((row) => row.id)).toEqual([2, 1]);
    const x = { name: "ა", sold: 1, leads: 2, contracted: 1, lead: null, cycle: null, id: 1 };
    const y = { name: "ა", sold: 1, leads: 2, contracted: 1, lead: null, cycle: null, id: 2 };
    expect(sortResponsible([x, y], { key: "lead", dir: "desc" }).map((row) => row.id)).toEqual([1, 2]);
    expect(sortResponsible([y, x], { key: "cycle", dir: "asc" }).map((row) => row.id)).toEqual([2, 1]);
  });
});
