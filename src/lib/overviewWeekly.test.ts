import { describe, expect, it } from "vitest";
import {
  WEEKLY_COLUMN_PX,
  buildWeeklySeries,
  weekOf,
  weeklyChartMinWidth,
  weeklyCountLabel,
  weeklyMinPointSize,
} from "./overviewWeekly";

/** თბილისის კედლის დრო → createdMs. */
const tb = (day: string, time = "12:00:00") => Date.parse(`${day}T${time}+04:00`);

describe("კვირა ორშაბათი–კვირა", () => {
  it.each([
    ["2026-12-14", "2026-12-14"],
    ["2026-12-15", "2026-12-14"],
    ["2026-12-16", "2026-12-14"],
    ["2026-12-17", "2026-12-14"],
    ["2026-12-18", "2026-12-14"],
    ["2026-12-19", "2026-12-14"],
    ["2026-12-20", "2026-12-14"],
  ])("%s იმავე ორშაბათზეა (%s)", (day, monday) => {
    expect(weekOf(day)).toBe(monday);
  });

  it("კვირა წინა ორშაბათს ეკუთვნის, ორშაბათი ახალ კვირას იწყებს", () => {
    expect(weekOf("2026-12-13")).toBe("2026-12-07");
    expect(weekOf("2026-12-14")).toBe("2026-12-14");
  });

  it("თვის და წლის გადასვლა წინა ორშაბათზე რჩება", () => {
    expect(weekOf("2026-02-23")).toBe("2026-02-23");
    expect(weekOf("2026-03-01")).toBe("2026-02-23");
    expect(weekOf("2026-12-28")).toBe("2026-12-28");
    expect(weekOf("2026-12-31")).toBe("2026-12-28");
    expect(weekOf("2027-01-01")).toBe("2026-12-28");
    expect(weekOf("2027-01-03")).toBe("2026-12-28");
    expect(weekOf("2027-01-04")).toBe("2027-01-04");
    expect(weekOf("2025-12-31")).toBe("2025-12-29");
    expect(weekOf("2026-01-01")).toBe("2025-12-29");
  });

  it("ნაკიანი თებერვლის ბოლო კვირა მარტის ორშაბათამდეა", () => {
    expect(weekOf("2024-02-26")).toBe("2024-02-26");
    expect(weekOf("2024-02-29")).toBe("2024-02-26");
    expect(weekOf("2024-03-03")).toBe("2024-02-26");
    expect(weekOf("2024-03-04")).toBe("2024-03-04");
  });
});

describe("კვირის სერია", () => {
  it("created და sold ზუსტად ითვლება, რიგი ქრონოლოგიურია, ლეიბლი DD.MM-ია", () => {
    const rows = buildWeeklySeries(
      [
        { createdMs: tb("2027-01-03", "23:59:59") },
        { createdMs: tb("2026-12-14", "00:00:00") },
        { createdMs: tb("2026-12-16", "15:30:00") },
        { createdMs: tb("2026-12-13", "23:59:59") },
      ],
      [
        { contract_date: "2027-01-04" },
        { contract_date: "2026-12-20" },
        { contract_date: "2026-12-14" },
      ],
    );
    expect(rows).toEqual([
      { week: "2026-12-07", label: "07.12", created: 1, sold: 0 },
      { week: "2026-12-14", label: "14.12", created: 2, sold: 2 },
      { week: "2026-12-28", label: "28.12", created: 1, sold: 0 },
      { week: "2027-01-04", label: "04.01", created: 0, sold: 1 },
    ]);
    expect(rows.map((row) => row.week)).toEqual([...rows.map((row) => row.week)].sort());
    expect(rows.every((row) => /^\d{2}\.\d{2}$/.test(row.label))).toBe(true);
  });

  it("ცარიელი შენატანი ცარიელ სერიას აბრუნებს", () => {
    expect(buildWeeklySeries([], [])).toEqual([]);
  });

  it("მხოლოდ შექმნილი ან მხოლოდ გაყიდული კვირა რჩება, ცარიელი ხელშეკრულების თარიღი არ ემატება", () => {
    expect(buildWeeklySeries(
      [{ createdMs: tb("2026-12-16") }],
      [],
    )).toEqual([{ week: "2026-12-14", label: "14.12", created: 1, sold: 0 }]);

    expect(buildWeeklySeries(
      [],
      [{ contract_date: "2026-12-09" }],
    )).toEqual([{ week: "2026-12-07", label: "07.12", created: 0, sold: 1 }]);

    expect(buildWeeklySeries(
      [{ createdMs: tb("2026-12-16") }],
      [{ contract_date: null }, { contract_date: "" }, { contract_date: "2026-12-09" }],
    )).toEqual([
      { week: "2026-12-07", label: "07.12", created: 0, sold: 1 },
      { week: "2026-12-14", label: "14.12", created: 1, sold: 0 },
    ]);
  });
});

describe("სვეტის რიცხვი და სიგანე", () => {
  it("ნული არ იწერება, დადებითი რიცხვი ზუსტად რჩება", () => {
    expect(weeklyCountLabel(0)).toBe("");
    expect(weeklyCountLabel("0")).toBe("");
    expect(weeklyCountLabel(25)).toBe("25");
    expect(weeklyCountLabel(300)).toBe("300");
  });

  it("0-ზე სვეტის მინიმუმი 0-ია, დადებითზე 3px", () => {
    expect(weeklyMinPointSize(0)).toBe(0);
    expect(weeklyMinPointSize(-1)).toBe(0);
    expect(weeklyMinPointSize(null)).toBe(0);
    expect(weeklyMinPointSize(undefined)).toBe(0);
    expect(weeklyMinPointSize(1)).toBe(3);
    expect(weeklyMinPointSize(25)).toBe(3);
    expect(weeklyMinPointSize(300)).toBe(3);
  });

  it("თითო კვირას საკუთარი მინიმალური სიგანე აქვს", () => {
    expect(weeklyChartMinWidth(0)).toBe(0);
    expect(weeklyChartMinWidth(1)).toBe(WEEKLY_COLUMN_PX + 36);
    expect(weeklyChartMinWidth(8)).toBe(8 * WEEKLY_COLUMN_PX + 36);
    expect(weeklyChartMinWidth(12) - weeklyChartMinWidth(8)).toBe(4 * WEEKLY_COLUMN_PX);
  });
});
