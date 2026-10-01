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

function blocksFor(part: LabelPart, size: LabelSize): Block[] {
  const thermal = size === "thermal";
  const big = thermal ? 8 : 9;
  const small = thermal ? 7 : 8;
  const partNo = (part.partNo ?? "").trim();
  const rack = (part.rack ?? "").trim();
  const blocks: Block[] = [
    { font: "Helvetica-Bold", size: big, maxLines: 2, text: part.name },
    {
      font: "Helvetica",
      size: small,
      maxLines: 1,
      text: partNo === "" ? "No part number" : `Part no. ${partNo}`,
    },
    { font: "Helvetica-Bold", size: big, maxLines: 2, text: part.sku },
  ];
  if (rack !== "") {
    blocks.push({
      font: "Helvetica",
      size: small,
      maxLines: 1,
      text: `Rack ${rack}`,
    });
  }
  return blocks;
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
  for (const block of blocksFor(part, size)) {
    doc.font(block.font).fontSize(block.size);
    const lines = fitLines(
      toWinAnsi(block.text),
      box.width,
      block.maxLines,
      (s) => doc.widthOfString(s),
    );
    for (const line of lines) {
      if (y + block.size > box.bottom) return;
      doc.text(line, box.x, y, { lineBreak: false });
      y += block.size * PITCH;
    }
    y += gap;
  }
}

function drawQr(doc: Doc, sku: string, size: LabelSize, slot: number): void {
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
    drawQr(doc, part.sku, size, slot);
    drawText(doc, part, size, textBox(size, slot));
  });
  doc.end();
  return done;
}
