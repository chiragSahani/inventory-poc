import type { NextFunction, Request, Response } from "express";
import multer from "multer";

import { sendError } from "../util/response.util.js";

const MAX_BYTES = 10 * 1024 * 1024;

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 4, fieldSize: 1024, parts: 6 },
}).single("file");

const startsWith = (buf: Buffer, bytes: number[], at = 0): boolean =>
  bytes.every((b, i) => buf[at + i] === b);

// The type comes from the file's first bytes, never from its name or the browser's claim.
export function sniffInvoiceFile(buf: Buffer): string | null {
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return "application/pdf";
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8))
    return "image/webp";
  return null;
}

export function uploadInvoiceFile(req: Request, res: Response, next: NextFunction): void {
  parser(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      sendError(res, 413, "FILE_TOO_LARGE", "The file is larger than 10 MB.");
      return;
    }
    if (err || !req.file) {
      sendError(res, 400, "VALIDATION_ERROR", "file: Attach a PDF or a photo of the invoice.");
      return;
    }
    const type = sniffInvoiceFile(req.file.buffer);
    if (!type) {
      sendError(res, 400, "UNSUPPORTED_FILE", "Use a PDF, JPG, PNG or WebP file.");
      return;
    }
    res.locals.invoiceFile = { buffer: req.file.buffer, type, name: req.file.originalname.slice(0, 200) };
    next();
  });
}
