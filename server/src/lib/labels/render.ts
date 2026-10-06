import PDFDocument from "pdfkit";

import type { LabelPart, LabelSize } from "../../types/label.types.js";
import {
  A4_PER_PAGE,
  THERMAL_PAGE,
  qrPlacement,
  textBox,
  type TextBox,
} from "./geometry.js";
import { darkRuns, qrMatrix } from "./qr.js";
import { fitLines, toWinAnsi } from "./text.js";

type Doc = InstanceType<typeof PDFDocument>;

interface Block {
  font: "Helvetica" | "Helvetica-Bold";
  size: number;
  maxLines: number;
  text: string;
}

const PITCH = 1.15;

// The name only, in bold capitals under the QR code: the same as the label on screen.
function blocksFor(part: LabelPart, size: LabelSize): Block[] {
  const thermal = size === "thermal";
  return [{ font: "Helvetica-Bold", size: thermal ? 7 : 9, maxLines: 2, text: part.name.toUpperCase() }];
}

function drawText(
  doc: Doc,
  part: LabelPart,
  size: LabelSize,
  box: TextBox,
): void {
  const gap = size === "thermal" ? 1.5 : 2;
  let y = box.y;
  doc.fillColor("black");
  for (const wanted of blocksFor(part, size)) {
    // A tall QR code (a long part code) leaves little room: the name shrinks to fit rather than disappear.
    const room = box.bottom - y;
    const fits = room >= wanted.size * PITCH;
    const block = fits ? wanted : { ...wanted, size: Math.max(5, Math.min(wanted.size, room - 0.5)) };
    doc.font(block.font).fontSize(block.size);
    const lines = fitLines(
      toWinAnsi(block.text),
      box.width,
      block.maxLines,
      (s) => doc.widthOfString(s),
    );
    for (const line of lines) {
      if (y + block.size > box.bottom) return;
      doc.text(line, box.x + (box.width - doc.widthOfString(line)) / 2, y, { lineBreak: false });
      y += block.size * PITCH;
    }
    y += gap;
  }
}

// Draws the QR code and returns where its bottom edge, quiet zone included, ends on the page.
function drawQr(doc: Doc, sku: string, size: LabelSize, slot: number): number {
  const matrix = qrMatrix(sku);
  const at = qrPlacement(size, matrix.size, slot);
  if (at === null) throw new Error("Part code does not fit on a label.");
  for (const run of darkRuns(matrix)) {
    doc.rect(
      at.x + run.col * at.modulePt,
      at.y + run.row * at.modulePt,
      run.len * at.modulePt,
      at.modulePt,
    );
  }
  doc.fill("black");
  return at.y + (matrix.size + 2) * at.modulePt;
}

function startPage(doc: Doc, size: LabelSize, index: number): void {
  if (size === "thermal") {
    doc.addPage({ size: THERMAL_PAGE, margin: 0 });
  } else if (index % A4_PER_PAGE === 0) {
    doc.addPage({ size: "A4", margin: 0 });
  }
}

export function renderLabels(
  parts: LabelPart[],
  size: LabelSize,
): Promise<Buffer> {
  const doc = new PDFDocument({
    autoFirstPage: false,
    margin: 0,
    info: { Title: "Part labels" },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  parts.forEach((part, index) => {
    startPage(doc, size, index);
    const slot = size === "a4" ? index % A4_PER_PAGE : 0;
    const qrBottom = drawQr(doc, part.sku, size, slot);
    const box = textBox(size, slot);
    drawText(doc, part, size, { ...box, y: Math.max(box.y, qrBottom) });
  });
  doc.end();
  return done;
}
