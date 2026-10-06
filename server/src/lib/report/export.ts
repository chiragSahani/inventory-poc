import PDFDocument from "pdfkit";
import * as XLSX from "xlsx";

import { toWinAnsi } from "../labels/text.js";
import type { Cell, Col, ReportTable } from "./table.js";

export type Format = "csv" | "xlsx" | "pdf";
export interface FileOut {
  filename: string;
  type: string;
  body: Buffer | string;
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const fileBase = (t: ReportTable): string => `${slug(t.title)}${t.period ? `-${t.period.from}-to-${t.period.to}` : `-${new Date().toISOString().slice(0, 10)}`}`;

// A text cell that starts like a formula would run in a spreadsheet; prefix it so it is read as text.
export function csvCell(v: Cell): string {
  if (v === null) return "";
  const s = String(v);
  const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function bodyRows(t: ReportTable): Cell[][] {
  const line = (r: Record<string, Cell>): Cell[] => t.columns.map((c) => r[c.key] ?? null);
  return [...t.rows.map(line), ...(t.totals ? [line(t.totals)] : [])];
}

function toCsv(t: ReportTable): FileOut {
  const rows = [t.columns.map((c) => c.label), ...bodyRows(t)];
  return { filename: `${fileBase(t)}.csv`, type: "text/csv; charset=utf-8", body: `${rows.map((r) => r.map((c) => csvCell(c)).join(",")).join("\r\n")}\r\n` };
}

const FORMATS: Record<Col["type"], string | undefined> = {
  text: undefined,
  int: "#,##0",
  decimal: "#,##0.0",
  money: "#,##0.00",
  pct: '0.0"%"',
  date: "dd-mmm-yyyy",
  datetime: "dd-mmm-yyyy hh:mm",
};

function cell(v: Cell, type: Col["type"]): XLSX.CellObject | null {
  if (v === null) return null;
  if (type === "date" || type === "datetime") return { t: "d", v: new Date(v), z: FORMATS[type] };
  if (typeof v === "number") return { t: "n", v, z: FORMATS[type] };
  return { t: "s", v };
}

function toXlsx(t: ReportTable): FileOut {
  const head: (XLSX.CellObject | null)[][] = [
    [{ t: "s", v: t.title }],
    ...(t.period ? [[{ t: "s", v: t.period.label } as XLSX.CellObject]] : []),
    ...t.facts.map((f) => [{ t: "s", v: f.label } as XLSX.CellObject, cell(f.value, f.type), ...(f.note ? [{ t: "s", v: f.note } as XLSX.CellObject] : [])]),
    [],
  ];
  const table = [t.columns.map((c): XLSX.CellObject => ({ t: "s", v: c.label })), ...bodyRows(t).map((r) => r.map((v, i) => cell(v, t.columns[i].type)))];
  const ws = XLSX.utils.aoa_to_sheet([...head, ...table], { cellDates: true });
  const widest = (i: number): number => Math.min(40, Math.max(t.columns[i].label.length, ...t.rows.slice(0, 200).map((r) => String(r[t.columns[i].key] ?? "").length)) + 2);
  ws["!cols"] = t.columns.map((_, i) => ({ wch: widest(i) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, t.title.slice(0, 31));
  const body = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return { filename: `${fileBase(t)}.xlsx`, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body };
}

const rupees = (n: number): string => `Rs ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string): string => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function shown(v: Cell, type: Col["type"]): string {
  if (v === null) return "";
  if (typeof v === "string" && type !== "date" && type !== "datetime") return v;
  const n = Number(v);
  switch (type) {
    case "money":
      return rupees(n);
    case "pct":
      return `${n}%`;
    case "decimal":
      return n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
    case "int":
      return n.toLocaleString("en-IN");
    case "date":
      return day(String(v));
    case "datetime":
      return `${day(String(v))} ${new Date(String(v)).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;
    default:
      return String(v);
  }
}

const TEXT_WEIGHT = 2.2;
const MARGIN = 36;
const ROW = 18;

function toPdf(t: ReportTable): Promise<FileOut> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: MARGIN, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve({ filename: `${fileBase(t)}.pdf`, type: "application/pdf", body: Buffer.concat(chunks) }));
    doc.on("error", reject);
    const w = (s: string): string => toWinAnsi(s);
    const width = doc.page.width - MARGIN * 2;
    const weights = t.columns.map((c) => (c.type === "text" ? TEXT_WEIGHT : 1));
    const unit = width / weights.reduce((a, b) => a + b, 0);
    const xs = weights.map((_, i) => MARGIN + weights.slice(0, i).reduce((a, b) => a + b, 0) * unit);

    doc.font("Helvetica-Bold").fontSize(16).text(w(t.title), MARGIN, MARGIN);
    doc.font("Helvetica").fontSize(9).fillColor("#555555").text(w([t.period?.label, `Made ${day(new Date().toISOString())}`].filter(Boolean).join("  |  ")));
    doc.moveDown(0.6).fillColor("#000000");
    for (const f of t.facts) doc.font("Helvetica-Bold").fontSize(10).text(w(`${f.label}: ${shown(f.value, f.type) || "-"}${f.note ? `, ${f.note}` : ""}`));
    doc.moveDown(0.6);

    const header = (y: number): void => {
      doc.font("Helvetica-Bold").fontSize(8);
      t.columns.forEach((c, i) => doc.text(w(c.label), xs[i], y, { width: unit * weights[i] - 6, height: ROW, ellipsis: true, align: c.type === "text" ? "left" : "right" }));
      doc.moveTo(MARGIN, y + ROW - 4).lineTo(MARGIN + width, y + ROW - 4).strokeColor("#999999").lineWidth(0.5).stroke();
    };
    let y = doc.y;
    header(y);
    y += ROW;
    const lines = [...t.rows, ...(t.totals ? [t.totals] : [])];
    lines.forEach((r, n) => {
      if (y > doc.page.height - MARGIN - ROW * 2) {
        doc.addPage();
        y = MARGIN;
        header(y);
        y += ROW;
      }
      doc.font(t.totals && n === lines.length - 1 ? "Helvetica-Bold" : "Helvetica").fontSize(8);
      t.columns.forEach((c, i) => doc.text(w(shown(r[c.key] ?? null, c.type)), xs[i], y, { width: unit * weights[i] - 6, height: ROW, ellipsis: true, lineBreak: false, align: c.type === "text" ? "left" : "right" }));
      y += ROW;
    });
    if (t.total > t.rows.length) doc.font("Helvetica-Oblique").fontSize(8).text(w(`Showing ${t.rows.length} of ${t.total} rows.`), MARGIN, y + 6);

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font("Helvetica").fontSize(8).fillColor("#555555").text(`Page ${i + 1} of ${pages.count}`, MARGIN, doc.page.height - MARGIN + 8, { width, align: "right", lineBreak: false });
    }
    doc.end();
  });
}

export async function renderReport(t: ReportTable, format: Format): Promise<FileOut> {
  if (format === "csv") return toCsv(t);
  if (format === "xlsx") return toXlsx(t);
  return toPdf(t);
}
