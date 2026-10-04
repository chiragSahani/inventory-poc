import type { Part } from "./parts";

const CELL_FORMULA = /^[=+\-@\t\r]/;
const csvCell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = CELL_FORMULA.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** The selected rows as a csv the person can open in Excel. Text that would run as a formula is made plain. */
export function partsCsv(parts: Part[]): string {
  const head = ["Code", "Part name", "Part number", "Category", "Rack", "On hand", "Reorder at"];
  const rows = parts.map((p) => [p.sku, p.name, p.partNo, p.category, p.rack, p.onHand, p.minStock ?? 0]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function downloadCsv(parts: Part[]): void {
  const url = URL.createObjectURL(new Blob([`\uFEFF${partsCsv(parts)}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "parts.csv";
  link.click();
  URL.revokeObjectURL(url);
}
