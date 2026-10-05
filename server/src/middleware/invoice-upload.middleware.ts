import type { NextFunction, Request, Response } from "express";
import multer from "multer";

import { sniffInvoiceFile } from "../lib/sniff.js";
import { sendError } from "../util/response.util.js";

const MAX_BYTES = 10 * 1024 * 1024;

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 4, fieldSize: 1024, parts: 6 },
}).single("file");

export { sniffInvoiceFile } from "../lib/sniff.js";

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
