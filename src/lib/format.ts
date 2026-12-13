// თბილისის დრო (UTC+4, ზაფხულის დროის გარეშე) — ფორმატი დდ.თთ.წწწწ, ბრაუზერის ენისგან დამოუკიდებლად
const tb = (iso: string | number) => new Date(new Date(iso).getTime() + 4 * 3600_000).toISOString();
export const fmtDate = (iso?: string | number | null) => {
  if (!iso) return "—";
  const s = tb(iso);
  return `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
};
/** "YYYY-MM-DD" (უკვე თბილისის დღე) → დდ.თთ.წწწწ */
export const fmtDay = (d?: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "—");
export const fmtDateTime = (iso?: string | number | null) => (iso ? `${fmtDate(iso)} ${tb(iso).slice(11, 16)}` : "—");
export const fmtNum = (n?: number | null, d = 0) =>
  n === null || n === undefined || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 }).replace(/,/g, " ");
export const fmtMoney = (n?: number | null, cur = "USD") => (n === null || n === undefined || !n ? "—" : `${fmtNum(n)} ${cur === "USD" ? "$" : cur === "GEL" ? "₾" : cur ?? ""}`.trim());
export const fmtPct = (x: number | null | undefined, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? "—" : `${(x * 100).toFixed(d)}%`);
export const pct = (a: number, b: number) => (b ? a / b : null);

/** YYYY-MM-DD თბილისის დროით */
export const localDay = (ms: number) => new Date(ms + 4 * 3600_000).toISOString().slice(0, 10);

function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Excel/Sheets ფორმულას არ გაუშვებს: = + - @ და ტაბი/CR თავში ბრჭყალით იწერება. */
export function neutralizeSpreadsheetFormula(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** ფორმულის ინექცია ტექსტურ უჯრაში იჭრება. რიცხვი რიცხვად რჩება. */
export function csvEscape(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const s = neutralizeSpreadsheetFormula(value);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return "﻿" + rows.map((r) => r.map(csvEscape).join(",")).join("\n");
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  saveBlob(filename, new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
}

/** Excel-ში პირდაპირ გახსნადი ცხრილი, დამატებითი ბიბლიოთეკის გარეშე. */
export function excelWorkbookXml(rows: (string | number | null | undefined)[][], sheet = "რეპორტი"): string {
  const xmlEsc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cell = (v: string | number | null | undefined) => {
    if (typeof v === "number" && Number.isFinite(v)) return `<Cell><Data ss:Type="Number">${v}</Data></Cell>`;
    return `<Cell><Data ss:Type="String">${xmlEsc(neutralizeSpreadsheetFormula(v))}</Data></Cell>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Worksheet ss:Name="${xmlEsc(sheet)}"><Table>
${rows.map((r) => `<Row>${r.map(cell).join("")}</Row>`).join("")}
</Table></Worksheet></Workbook>`;
}

export function downloadExcel(filename: string, rows: (string | number | null | undefined)[][], sheet = "რეპორტი") {
  const xml = excelWorkbookXml(rows, sheet);
  saveBlob(filename.endsWith(".xls") ? filename : `${filename}.xls`, new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" }));
}
