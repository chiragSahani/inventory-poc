import type { NextFunction, Request, Response } from "express";

import {
  markLabelsPrinted,
  partQr,
  printLabels,
  printPartLabel,
} from "../services/label.service.js";
import { sendBinary, sendOk } from "../util/response.util.js";
import type {
  LabelPdf,
  LabelSize,
  PrintLabelsInput,
  QrKind,
} from "../types/label.types.js";

function sendPdf(res: Response, pdf: LabelPdf): void {
  sendBinary(res, pdf.buffer, "application/pdf", {
    "Content-Disposition": `inline; filename="${pdf.filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
}

export async function printLabelsController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    sendPdf(res, await printLabels(res.locals.validated as PrintLabelsInput));
  } catch (err) {
    next(err);
  }
}

export async function partLabelController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { size, preview } = res.locals.validated as {
      size: LabelSize;
      preview?: "0" | "1";
    };
    sendPdf(
      res,
      await printPartLabel(String(req.params.sku), size, preview === "1"),
    );
  } catch (err) {
    next(err);
  }
}

export function partQrController(
  kind: QrKind,
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  return async (req, res, next) => {
    try {
      const body = await partQr(String(req.params.sku), kind);
      sendBinary(
        res,
        body,
        kind === "svg" ? "image/svg+xml; charset=utf-8" : "image/png",
        {
          "Cache-Control": "private, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      );
    } catch (err) {
      next(err);
    }
  };
}

export async function labelsPrintedController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { partIds } = res.locals.validated as { partIds: string[] };
    sendOk(res, { marked: await markLabelsPrinted(partIds) });
  } catch (err) {
    next(err);
  }
}
