import type { RequestHandler } from "express";

import { assertReport, buildReport, exportReport, reportsFor } from "../services/report.service.js";
import { sendBinary, sendOk } from "../util/response.util.js";
import type { ReportQuery } from "../validators/report.validator.js";

const queryOf = (res: Parameters<RequestHandler>[1]): ReportQuery => res.locals.validated as ReportQuery;

export const listReportsController: RequestHandler = (req, res) => {
  sendOk(res, reportsFor(req.user!.role));
};

export const getReportController: RequestHandler = (req, res, next) => {
  try {
    assertReport(String(req.params.id), req.user!.role);
  } catch (err) {
    next(err);
    return;
  }
  buildReport(String(req.params.id), queryOf(res)).then((t) => sendOk(res, t), next);
};

export const exportReportController: RequestHandler = (req, res, next) => {
  const q = queryOf(res);
  exportReport(String(req.params.id), q, q.format ?? "xlsx", req.user!.role).then((f) => sendBinary(res, f.body, f.type, { "Content-Disposition": `attachment; filename="${f.filename}"` }), next);
};
