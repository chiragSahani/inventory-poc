import type { RequestHandler } from "express";

import { REPORTS, buildReport, exportReport } from "../services/report.service.js";
import { sendBinary, sendOk } from "../util/response.util.js";
import type { ReportQuery } from "../validators/report.validator.js";

const queryOf = (res: Parameters<RequestHandler>[1]): ReportQuery => res.locals.validated as ReportQuery;

export const listReportsController: RequestHandler = (_req, res) => {
  sendOk(res, REPORTS);
};

export const getReportController: RequestHandler = (req, res, next) => {
  buildReport(String(req.params.id), queryOf(res)).then((t) => sendOk(res, t), next);
};

export const exportReportController: RequestHandler = (req, res, next) => {
  const q = queryOf(res);
  exportReport(String(req.params.id), q, q.format ?? "xlsx").then((f) => sendBinary(res, f.body, f.type, { "Content-Disposition": `attachment; filename="${f.filename}"` }), next);
};
