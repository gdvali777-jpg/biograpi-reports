import { describe, expect, it } from "vitest";
import {
  defaultSalesQuery,
  salesPeriodRange,
  salesQueryFromDays,
  tbilisiMonthDays,
} from "./salesRange";

const dec13 = Date.parse("2026-12-13T08:00:00Z");
const newYear = Date.parse("2026-12-31T21:00:00Z");

describe("თბილისის თვე და გაყიდვების ფანჯარა", () => {
  it("მიმდინარე თვე მთელი კალენდარული თვეა, არა დღევანდელამდე", () => {
    expect(tbilisiMonthDays(dec13)).toEqual(["2026-12-01", "2026-12-31"]);
    expect(salesPeriodRange("month", dec13)).toEqual(["2026-12-01", "2026-12-31"]);
    expect(salesPeriodRange("month", dec13)[1]).not.toBe("2026-12-13");
  });

  it("თბილისის შუაღამე წლის ბოლოს იანვარზე გადადის", () => {
    expect(tbilisiMonthDays(newYear)).toEqual(["2027-01-01", "2027-01-31"]);
  });

  it("ნაკიანი თებერვალი 29-მდეა", () => {
    expect(tbilisiMonthDays(Date.parse("2024-02-10T10:00:00Z"))).toEqual(["2024-02-01", "2024-02-29"]);
  });

  it("დღეები ჩათვლით timestamptz-ად იქცევა, ცარიელი წყვილი კი მთელი პერიოდია", () => {
    expect(salesQueryFromDays("2026-12-01", "2026-12-31", true)).toEqual({
      from: "2026-12-01T00:00:00+04:00",
      to: "2026-12-31T23:59:59.999+04:00",
      includeActiveBooked: true,
    });
    expect(salesQueryFromDays("", "", true)).toEqual({
      from: null,
      to: null,
      includeActiveBooked: true,
    });
  });

  it("ნაგულისხმევი ჩატვირთვა მიმდინარე თვეა და ღია ჯავშანს ტოვებს", () => {
    expect(defaultSalesQuery(dec13)).toEqual({
      from: "2026-12-01T00:00:00+04:00",
      to: "2026-12-31T23:59:59.999+04:00",
      includeActiveBooked: true,
    });
  });

  it("არჩეული კალენდარული თვე ჩათვლითია", () => {
    expect(salesPeriodRange("2026-11")).toEqual(["2026-11-01", "2026-11-30"]);
    expect(salesQueryFromDays("2026-11-01", "2026-11-30", true)).toEqual({
      from: "2026-11-01T00:00:00+04:00",
      to: "2026-11-30T23:59:59.999+04:00",
      includeActiveBooked: true,
    });
  });

  it("სხვა პერიოდები თავის დღეებზე რჩება", () => {
    expect(salesPeriodRange("prev", Date.parse("2026-03-15T10:00:00Z"))).toEqual(["2026-02-01", "2026-02-28"]);
    expect(salesPeriodRange("30", dec13)).toEqual(["2026-11-14", "2026-12-13"]);
    expect(salesPeriodRange("year", dec13)).toEqual(["2026-01-01", "2026-12-13"]);
    expect(salesPeriodRange("all", dec13)).toEqual(["", ""]);
  });
});
