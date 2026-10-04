import { Counter, Histogram } from "prom-client";

import { registry } from "./metrics.js";

export type LoginMethod = "password" | "code";
export type LoginOutcome = "success" | "failure" | "locked";
export type RefreshOutcome =
  "rotated" | "grace" | "reuse_detected" | "rejected";
export type DecisionOutcome =
  | "waiting"
  | "approved"
  | "rejected"
  | "already_voted"
  | "already_decided"
  | "held_back";
export type MoveType =
  "opening" | "receive" | "issue" | "return" | "adjust" | "reversal";
export type LabelSize = "thermal" | "a4";
export type ImportAction = "add" | "update" | "skip";
export type PoAction =
  "create" | "approve" | "hold" | "confirm" | "dispatch" | "cant_supply";

const logins = new Counter({
  name: "auth_logins_total",
  help: "Login attempts",
  labelNames: ["method", "outcome"],
  registers: [registry],
});

const lockouts = new Counter({
  name: "auth_lockouts_total",
  help: "Accounts locked after too many failures",
  registers: [registry],
});

const refreshes = new Counter({
  name: "auth_refresh_total",
  help: "Refresh token exchanges",
  labelNames: ["outcome"],
  registers: [registry],
});

const issueCreated = new Counter({
  name: "issue_requests_created_total",
  help: "Issue requests created",
  labelNames: ["status", "unusual"],
  registers: [registry],
});

const issueDecisions = new Counter({
  name: "issue_request_decisions_total",
  help: "Issue request decisions",
  labelNames: ["outcome", "role"],
  registers: [registry],
});

const stockUnits = new Counter({
  name: "stock_move_units_total",
  help: "Units moved, by move type",
  labelNames: ["type"],
  registers: [registry],
});

const invoicePosts = new Counter({
  name: "invoice_posts_total",
  help: "Invoice post attempts",
  labelNames: ["outcome"],
  registers: [registry],
});

const imports = new Counter({
  name: "parts_imports_total",
  help: "Parts sheet imports",
  labelNames: ["mode"],
  registers: [registry],
});

const importRows = new Counter({
  name: "parts_import_rows_total",
  help: "Parts sheet rows committed",
  labelNames: ["action"],
  registers: [registry],
});

const labelsRendered = new Counter({
  name: "labels_rendered_total",
  help: "Labels rendered",
  labelNames: ["size", "marked"],
  registers: [registry],
});

const labelDuration = new Histogram({
  name: "labels_render_duration_seconds",
  help: "Label PDF render time",
  labelNames: ["size"],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
  registers: [registry],
});

const poTransitions = new Counter({
  name: "purchase_order_transitions_total",
  help: "Purchase order transitions",
  labelNames: ["action", "changed"],
  registers: [registry],
});

export function recordLogin(method: LoginMethod, outcome: LoginOutcome): void {
  logins.labels(method, outcome).inc();
}

export function recordLockout(): void {
  lockouts.inc();
}

export function recordRefresh(outcome: RefreshOutcome): void {
  refreshes.labels(outcome).inc();
}

export function recordIssueCreated(
  status: "approved" | "pending",
  unusual: boolean,
): void {
  issueCreated.labels(status, String(unusual)).inc();
}

export function recordIssueDecision(
  outcome: DecisionOutcome,
  role: "manager" | "admin",
): void {
  issueDecisions.labels(outcome, role).inc();
}

export function recordStockUnits(type: MoveType, qty: number): void {
  stockUnits.labels(type).inc(Math.abs(qty));
}

export function recordInvoicePost(outcome: "posted" | "already_posted"): void {
  invoicePosts.labels(outcome).inc();
}

export function recordImport(mode: "preview" | "commit"): void {
  imports.labels(mode).inc();
}

export function recordImportRows(action: ImportAction, count: number): void {
  if (count > 0) importRows.labels(action).inc(count);
}

export function recordLabels(
  size: LabelSize,
  marked: boolean,
  count: number,
  seconds: number,
): void {
  labelsRendered.labels(size, String(marked)).inc(count);
  labelDuration.labels(size).observe(seconds);
}

export function recordPoTransition(action: PoAction, changed: boolean): void {
  poTransitions.labels(action, String(changed)).inc();
}
