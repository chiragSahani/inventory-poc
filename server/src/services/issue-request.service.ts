import { z } from "zod";

import {
  recordIssueCreated,
  recordIssueDecision,
  recordStockUnits,
} from "../lib/business-metrics.js";
import { withTransaction, type DbSession } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { withSpan } from "../lib/telemetry.js";
import { toPartDto } from "../mappers/part.mapper.js";
import { bumpCounter } from "../repositories/counter.repository.js";
import {
  findRequestById,
  insertRequest,
  pullVote,
  pushVoteIfRoleNotVoted,
  setStatusIfPending,
  sumPendingQty,
} from "../repositories/issue-request.repository.js";
import { findPartById } from "../repositories/part.repository.js";
import { markReordersReceived } from "../repositories/reorder.repository.js";
import { findSettingValue } from "../repositories/setting.repository.js";
import {
  insertMove,
  sumQtyBySku,
} from "../repositories/stock-move.repository.js";
import type {
  AutoApproveRule,
  CreateIssueRequestInput,
  CreateIssueRequestResult,
  DecideIssueRequestInput,
  DecideIssueRequestResult,
  DecisionOutcome,
  RequestStatus,
} from "../types/issue-request.types.js";
import { AppError } from "../util/app-error.js";
import { syncPoReceipts } from "./purchase-order-flow.service.js";
import { usualWeek } from "./stock.service.js";

const ruleSchema = z.object({ on: z.boolean(), limit: z.number() });
const DEFAULT_RULE: AutoApproveRule = { on: true, limit: 150 };
const RULE_OFF: AutoApproveRule = { on: false, limit: 0 };
const ANY_REQUESTER = { requestedBy: null };

export function formatRequestId(seq: number): string {
  return `R-${String(seq).padStart(4, "0")}`;
}

export function isUnusual(qty: number, usual: number): boolean {
  return qty > Math.max(3, Math.ceil(usual * 2));
}

export interface AutoApproveCheck {
  rule: AutoApproveRule;
  unusual: boolean;
  price: number | undefined;
  qty: number;
  criticality: string | undefined;
}

export function shouldAutoApprove(check: AutoApproveCheck): boolean {
  if (!check.rule.on || check.unusual || check.criticality === "Vital")
    return false;
  if (check.price == null) return false;
  return (
    Math.round(check.price * 100) * check.qty <=
    Math.round(check.rule.limit * 100)
  );
}

function resolveRule(raw: unknown): AutoApproveRule {
  if (raw === undefined) return DEFAULT_RULE;
  const parsed = ruleSchema.safeParse(raw);
  return parsed.success ? parsed.data : RULE_OFF;
}

function notEnough(available: number, name: string): AppError {
  return new AppError(
    "NOT_ENOUGH_STOCK",
    409,
    `Only ${Math.max(available, 0)} × ${name} available`,
  );
}

type PartDto = ReturnType<typeof toPartDto>;

interface AutoDecision {
  unusual: boolean;
  rule: AutoApproveRule;
  auto: boolean;
}

async function decideAuto(
  input: CreateIssueRequestInput,
  part: PartDto,
  usual: number,
  session: DbSession,
): Promise<AutoDecision> {
  const unusual = isUnusual(input.qty, usual);
  const rule = resolveRule(await findSettingValue("auto_approve", session));
  const auto =
    input.kind !== "receive" &&
    shouldAutoApprove({
      rule,
      unusual,
      price: part.price,
      qty: input.qty,
      criticality: part.criticality,
    });
  return { unusual, rule, auto };
}

async function recordRequest(
  input: CreateIssueRequestInput,
  id: string,
  part: PartDto,
  decision: AutoDecision,
  session: DbSession,
): Promise<void> {
  const { unusual, rule, auto } = decision;
  const value =
    auto && part.price != null
      ? (Math.round(part.price * 100) * input.qty) / 100
      : 0;
  await insertRequest(
    {
      _id: id,
      sku: input.sku,
      qty: input.qty,
      requested_by: input.requestedBy,
      machine: input.machine,
      requested_by_name: input.requestedByName,
      channel: input.channel ?? "counter",
      reason: input.reason,
      via: input.via,
      status: auto ? "approved" : "pending",
      unusual,
      ...(input.kind === "receive" ? { kind: "receive" as const } : {}),
      ...(input.ref ? { ref: input.ref } : {}),
      auto_reason: auto
        ? `Normal quantity, value ${value} under limit ${rule.limit}`
        : null,
    },
    session,
  );
  if (!auto) return;
  await insertMove(
    {
      sku: input.sku,
      qty: -input.qty,
      type: "issue",
      ref: `${id} · ${input.machine ?? ""}`,
      by_user: input.requestedBy,
    },
    session,
  );
}

async function createInSession(
  input: CreateIssueRequestInput,
  session: DbSession,
): Promise<CreateIssueRequestResult> {
  const partDoc = await findPartById(input.sku, session);
  if (!partDoc) throw new AppError("NOT_FOUND", 404, "Part not found.");
  const part = toPartDto(partDoc);

  const onHand = await sumQtyBySku(input.sku, session);
  if (input.kind !== "receive") {
    const pending = await sumPendingQty(input.sku, session);
    if (input.qty > onHand - pending)
      throw notEnough(onHand - pending, part.name);
  }

  const usual = await usualWeek(input.sku, session);
  const decision = await decideAuto(input, part, usual, session);
  const id = formatRequestId(await bumpCounter("issue_seq", session));
  await recordRequest(input, id, part, decision, session);
  const { auto, unusual } = decision;
  const status: RequestStatus = auto ? "approved" : "pending";
  let message = `Request ${id} sent for approval.`;
  if (auto) message = `${input.qty} × ${part.name} approved. Collect from the store.`;
  if (input.kind === "receive") message = `Receipt ${id} sent for approval. The stock is added once it is approved.`;
  return {
    id,
    status,
    partName: part.name,
    stock: onHand,
    usualWeek: Math.round(usual * 10) / 10,
    unusual,
    message,
  };
}

export async function createIssueRequest(
  input: CreateIssueRequestInput,
): Promise<CreateIssueRequestResult> {
  const created = await withTransaction((session) =>
    createInSession(input, session),
  );
  recordIssueCreated(
    created.status === "approved" ? "approved" : "pending",
    created.unusual,
  );
  if (created.status === "approved") recordStockUnits("issue", input.qty);
  logger.info(
    {
      event: "issue_request.created",
      id: created.id,
      sku: input.sku,
      qty: input.qty,
      status: created.status,
      unusual: created.unusual,
      userId: input.requestedBy,
    },
    "issue_request.created",
  );
  return created;
}

function result(
  id: string,
  status: RequestStatus,
  outcome: DecisionOutcome,
  message: string,
): DecideIssueRequestResult {
  return { id, status, outcome, message };
}

// A delivery the storekeeper scanned: one approval adds it to stock, and counts it against its order.
async function finalizeReceipt(
  id: string,
  sku: string,
  qty: number,
  requestedBy: string,
  ref: string | undefined,
  session: DbSession,
): Promise<DecideIssueRequestResult> {
  await insertMove({ sku, qty, type: "receive", ref: ref ?? `${id} · receipt`, by_user: requestedBy }, session);
  await markReordersReceived(sku, session);
  if (ref && /^PO-\d+$/.test(ref)) await syncPoReceipts(ref, session);
  await setStatusIfPending(id, "approved", session);
  return result(id, "approved", "approved", `Approved ${id}. ${qty} added to stock.`);
}

async function finalizeApproval(
  id: string,
  sku: string,
  qty: number,
  machine: string | undefined,
  requestedBy: string,
  role: DecideIssueRequestInput["role"],
  session: DbSession,
  receipt?: { ref?: string | null },
): Promise<DecideIssueRequestResult> {
  await bumpCounter(`part:${sku}`, session);
  if (receipt) return finalizeReceipt(id, sku, qty, requestedBy, receipt.ref ?? undefined, session);
  const stock = await sumQtyBySku(sku, session);
  if (stock < qty) {
    await pullVote(id, role, session);
    return result(
      id,
      "pending",
      "held_back",
      `Only ${stock} in stock now. Not approved yet.`,
    );
  }
  await insertMove(
    {
      sku,
      qty: -qty,
      type: "issue",
      ref: `${id} · ${machine ?? ""}`,
      by_user: requestedBy,
    },
    session,
  );
  await setStatusIfPending(id, "approved", session);
  return result(
    id,
    "approved",
    "approved",
    `Approved ${id}. Stock updated; the store will hand it over.`,
  );
}

function alreadyDecided(
  id: string,
  status: RequestStatus,
): DecideIssueRequestResult {
  return result(
    id,
    status,
    "already_decided",
    `${id} is already ${status}. Nothing changed.`,
  );
}

async function decideInSession(
  input: DecideIssueRequestInput,
  session: DbSession,
  pending: { qty: number; receipt?: boolean },
): Promise<DecideIssueRequestResult> {
  const { id, role } = input;
  pending.qty = 0;
  const req = await findRequestById(id, ANY_REQUESTER, session);
  if (!req) throw new AppError("NOT_FOUND", 404, `Request ${id} not found.`);
  if (req.requested_by.toString() === input.userId)
    throw new AppError(
      "FORBIDDEN",
      403,
      "You can't approve or decline a request you made.",
    );
  if (req.status !== "pending") return alreadyDecided(id, req.status);

  const voted = await pushVoteIfRoleNotVoted(
    id,
    {
      role,
      ok: input.approve,
      via: input.via,
      user_id: input.userId,
      ...(input.reason ? { reason: input.reason } : {}),
    },
    session,
  );
  if (!voted) {
    // Either this role already answered, or someone else's decision just settled the request.
    const now = await findRequestById(id, ANY_REQUESTER, session);
    if (now && now.status !== "pending") return alreadyDecided(id, now.status);
    return result(
      id,
      "pending",
      "already_voted",
      "You already answered this one.",
    );
  }

  if (!input.approve) {
    await setStatusIfPending(id, "rejected", session);
    return result(id, "rejected", "rejected", `Rejected ${id}.`);
  }
  // One approval from a manager or the owner settles the request: stock goes out now.
  pending.qty = req.qty;
  pending.receipt = req.kind === "receive";
  return finalizeApproval(
    id,
    req.sku,
    req.qty,
    req.machine ?? undefined,
    req.requested_by.toString(),
    role,
    session,
    req.kind === "receive" ? { ref: req.ref } : undefined,
  );
}

export async function decideIssueRequest(
  input: DecideIssueRequestInput,
): Promise<DecideIssueRequestResult> {
  return withSpan(
    "issue_request.decide",
    async () => {
      const pending: { qty: number; receipt?: boolean } = { qty: 0 };
      const decided = await withTransaction((session) =>
        decideInSession(input, session, pending),
      );
      if (decided.outcome === "approved")
        recordStockUnits(pending.receipt ? "receive" : "issue", pending.qty);
      reportDecision(input, decided);
      return decided;
    },
    { "app.issue_request.approve": input.approve },
  );
}

function reportDecision(
  input: DecideIssueRequestInput,
  decided: DecideIssueRequestResult,
): void {
  recordIssueDecision(decided.outcome, input.role);
  logger.info(
    {
      event: "issue_request.decided",
      id: decided.id,
      outcome: decided.outcome,
      role: input.role,
      userId: input.userId,
    },
    "issue_request.decided",
  );
}
