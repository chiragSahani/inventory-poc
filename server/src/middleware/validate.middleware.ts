import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";

import { sendError } from "../util/response.util.js";
import { zodIssues } from "../util/zod.util.js";

type ValidateSource = "body" | "query" | "multipart";

function inputOf(req: Request, source: ValidateSource): unknown {
  if (source === "body") return req.body;
  if (source === "query") return req.query;
  return { query: req.query, body: req.body ?? {} };
}

export function validate(
  schema: ZodType,
  source: ValidateSource,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(inputOf(req, source));
    if (!parsed.success) {
      sendError(res, 400, "VALIDATION_ERROR", zodIssues(parsed.error));
      return;
    }
    res.locals.validated = parsed.data;
    next();
  };
}
