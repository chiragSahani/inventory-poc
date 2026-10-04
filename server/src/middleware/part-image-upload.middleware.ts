import type { NextFunction, Request, Response } from "express";
import multer from "multer";

import { sendError } from "../util/response.util.js";
import { sniffInvoiceFile } from "./invoice-upload.middleware.js";

const MAX_BYTES = 5 * 1024 * 1024;

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 2, fieldSize: 1024, parts: 4 },
}).single("file");

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function uploadPartImage(req: Request, res: Response, next: NextFunction): void {
  parser(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      sendError(res, 413, "FILE_TOO_LARGE", "The picture is larger than 5 MB.");
      return;
    }
    if (err || !req.file) {
      sendError(res, 400, "VALIDATION_ERROR", "file: Attach a picture of the part.");
      return;
    }
    const type = sniffInvoiceFile(req.file.buffer);
    if (!type || !IMAGE_TYPES.has(type)) {
      sendError(res, 400, "UNSUPPORTED_FILE", "Use a JPG, PNG or WebP picture.");
      return;
    }
    res.locals.partImage = { buffer: req.file.buffer, type, name: req.file.originalname.slice(0, 200) };
    next();
  });
}
