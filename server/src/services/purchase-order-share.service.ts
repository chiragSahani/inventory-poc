import PDFDocument from "pdfkit";

import type { PurchaseOrderViewDto } from "../types/purchase-order.types.js";
import { toWinAnsi } from "../lib/labels/text.js";

const rupees = (n: number): string => `Rs ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The order as plain text, for pasting into WhatsApp or an email. */
export function poText(po: PurchaseOrderViewDto): string {
  const lines = po.lines.map((l, i) => {
    const gst = l.gstRate ? ` + ${l.gstRate}% GST` : "";
    const price = l.rate === undefined ? "" : ` at ${rupees(l.rate)}${gst}`;
    return `${i + 1}. ${l.name} (${l.sku}): ${l.qty}${price}`;
  });
  return [
    `Purchase order ${po.id}`,
    `To: ${po.supplierName}`,
    ...(po.expectedOn ? [`Please deliver by ${day(po.expectedOn)}`] : []),
    "",
    ...lines,
    "",
    ...(po.totals.total > 0 ? [`Total: ${rupees(po.totals.total)} (GST ${rupees(po.totals.gst)} included)`] : []),
    ...(po.notes ? ["", po.notes] : []),
    "",
    "Thank you.",
  ].join("\n");
}

export function poPdf(po: PurchaseOrderViewDto): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const t = (s: string): string => toWinAnsi(s);
    doc.font("Helvetica-Bold").fontSize(18).text(t(`Purchase order ${po.id}`));
    doc.font("Helvetica").fontSize(11).moveDown(0.5).text(t(`To: ${po.supplierName}`));
    if (po.expectedOn) doc.text(t(`Deliver by: ${day(po.expectedOn)}`));
    doc.moveDown();
    const cols = [48, 80, 300, 350, 420, 480];
    const head = ["#", "Part", "Qty", "Rate", "GST", "Amount"];
    doc.font("Helvetica-Bold").fontSize(10);
    const top = doc.y;
    head.forEach((h, i) => doc.text(h, cols[i], top, { width: (cols[i + 1] ?? 548) - cols[i] - 6, lineBreak: false }));
    doc.moveDown();
    doc.font("Helvetica");
    po.lines.forEach((l, i) => {
      const y = doc.y + 2;
      const amount = l.qty * (l.rate ?? 0) * (1 + (l.gstRate ?? 0) / 100);
      const cells = [String(i + 1), `${l.name} (${l.sku})`, String(l.qty), l.rate === undefined ? "" : rupees(l.rate), l.gstRate ? `${l.gstRate}%` : "", amount ? rupees(Math.round(amount * 100) / 100) : ""];
      cells.forEach((c, k) => doc.text(t(c), cols[k], y, { width: (cols[k + 1] ?? 548) - cols[k] - 6, lineBreak: false, ellipsis: true }));
      doc.moveDown(0.6);
    });
    doc.moveDown().font("Helvetica-Bold").text(t(`Total: ${rupees(po.totals.total)} (GST ${rupees(po.totals.gst)})`), 48);
    if (po.notes) doc.moveDown().font("Helvetica").text(t(po.notes), 48);
    doc.end();
  });
}
