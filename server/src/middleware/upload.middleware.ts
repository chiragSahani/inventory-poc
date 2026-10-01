import type { NextFunction, Request, Response } from "express";
import multer from "multer";

import { sniffFile } from "../lib/sheets/read-sheet.js";
import type { SheetKind } from "../types/part-import.types.js";
import { sendError } from "../util/response.util.js";

const MAX_BYTES = 5 * 1024 * 1024;

export interface UploadedSheet {
  buffer: Buffer;
  kind: SheetKind;
}

const parser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_BYTES,
    files: 1,
    fields: 4,
    fieldSize: 256 * 1024,
    parts: 6,
  },
}).single("file");

function sendUploadError(res: Response, err: unknown): void {
  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    sendError(res, 413, "FILE_TOO_LARGE", "The file is larger than 5 MB.");
    return;
  }
  sendError(res, 400, "VALIDATION_ERROR", "Attach one file in the file field.");
}

export function uploadSheet(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  parser(req, res, (err: unknown) => {
    if (err) {
      sendUploadError(res, err);
      return;
    }
    if (!req.file) {
      sendError(res, 400, "VALIDATION_ERROR", "file: Attach a file.");
      return;
    }
    try {
      const kind = sniffFile(req.file.buffer, req.file.originalname);
      const upload: UploadedSheet = { buffer: req.file.buffer, kind };
      res.locals.upload = upload;
      next();
    } catch (sniffErr) {
      next(sniffErr);
    }
  });
}
