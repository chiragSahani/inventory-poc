import { recordPoTransition } from "../lib/business-metrics.js";
import { withTransaction, type DbSession } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import {
  buildSummary,
  formatPoId,
  parseDateOnly,
  toDateOnly,
  toPurchaseOrderDto,
} from "../mappers/purchase-order.mapper.js";
import { bumpCounter } from "../repositories/counter.repository.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import {
  findPoById,
  insertPo,
  type PoHydrated,
  updatePoIf,
} from "../repositories/purchase-order.repository.js";
import { findSupplierById } from "../repositories/supplier.repository.js";
import type {
  CreatePurchaseOrderInput,
  PoAction,
  PoActionInput,
  PoActionResult,
  PoCondition,
  PoScope,
  PoSetDoc,
  PurchaseOrderDto,
} from "../types/purchase-order.types.js";
import { AppError } from "../util/app-error.js";
import { scopeFor } from "./purchase-order-query.service.js";

const DAY_MS = 86_400_000;
const DEFAULT_LEAD_DAYS = 7;

async function createInSession(
  input: CreatePurchaseOrderInput,
  session: DbSession,
): Promise<PurchaseOrderDto> {
  const supplier = await findSupplierById(input.supplierId, session);
  if (!supplier) throw new AppError("NOT_FOUND", 404, "Supplier not found.");
  if (supplier.blacklisted)
    throw new AppError("SUPPLIER_BLACKLISTED", 409, `${supplier.name} is blacklisted. Pick another vendor.`);
  const skus = input.lines.map((l) => l.sku);
  const parts = await findPartsByIds(skus, session);
  if (parts.length !== new Set(skus).size)
    throw new AppError("NOT_FOUND", 404, "Part not found.");
  const names = new Map(parts.map((p) => [String(p._id), p.name]));
  const id = formatPoId(await bumpCounter("po_seq", session));
  const doc = await insertPo(
    {
      _id: id,
      supplier_id: input.supplierId,
      lines: input.lines,
      summary: buildSummary(input.lines, names),
      created_by: input.createdBy,
    },
    session,
  );
  return toPurchaseOrderDto(doc);
}

export async function createPurchaseOrder(
  input: CreatePurchaseOrderInput,
): Promise<PurchaseOrderDto> {
  const po = await withTransaction((session) =>
    createInSession(input, session),
  );
  recordPoTransition("create", true);
  logger.info(
    {
      event: "po.created",
      id: po.id,
      lines: input.lines.length,
      supplierId: input.supplierId,
    },
    "po.created",
  );
  return po;
}

interface Transition {
  cond: PoCondition;
  set: PoSetDoc;
}

function conflict(message: string): AppError {
  return new AppError("PO_STAGE_CONFLICT", 409, message);
}

function noChange(po: PoHydrated, message: string): PoActionResult {
  return { purchaseOrder: toPurchaseOrderDto(po), changed: false, message };
}

function buildTransition(
  input: PoActionInput,
  expectedOn: Date | undefined,
): Transition {
  const now = new Date();
  const override = expectedOn ? { expected_on: expectedOn } : {};
  switch (input.action) {
    case "approve":
      return {
        cond: { stage: "draft" },
        set: {
          stage: "ordered",
          ordered_at: now,
          approved_by: input.user.sub,
          held: false,
          expected_on: expectedOn,
        },
      };
    case "hold":
      return { cond: { stage: "draft", held: false }, set: { held: true } };
    case "confirm":
      return {
        cond: {
          stage: "ordered",
          cant_supply: { $ne: true },
          confirmed_at: null,
        },
        set: { confirmed_at: now, ...override },
      };
    case "dispatch":
      return {
        cond: { stage: "ordered", cant_supply: { $ne: true } },
        set: { stage: "transit", dispatched_at: now, ...override },
      };
    case "cant-supply":
      return {
        cond: { stage: "ordered", cant_supply: { $ne: true } },
        set: { cant_supply: true },
      };
  }
}

function successMessage(
  action: PoAction,
  id: string,
  po: PoHydrated,
  supplierName: string,
): string {
  switch (action) {
    case "approve":
      return `${id} ordered from ${supplierName}. Expected by ${toDateOnly(po.expected_on as Date)}.`;
    case "hold":
      return `${id} kept on hold.`;
    case "confirm":
      return `Thank you. Mark ${id} as dispatched when the goods leave.`;
    case "dispatch":
      return `${id} marked as dispatched.`;
    case "cant-supply":
      return `Noted. ${id} marked as can't supply.`;
  }
}

function classifyMiss(action: PoAction, po: PoHydrated): PoActionResult {
  const id = String(po._id);
  const sent = po.stage !== "draft";
  const cantSupplyMsg = `${id} is marked as can't supply.`;
  const dispatchedMsg = `${id} is already dispatched.`;
  const past = po.stage === "transit" || po.stage === "received";
  if (action === "approve" && sent)
    return noChange(po, `${id} was already sent.`);
  if (action === "hold") {
    if (sent) throw conflict(`${id} was already sent.`);
    return noChange(po, `${id} kept on hold.`);
  }
  if (action === "confirm") {
    if (po.cant_supply) throw conflict(cantSupplyMsg);
    if (po.confirmed_at) return noChange(po, `${id} is already confirmed.`);
    if (past) return noChange(po, dispatchedMsg);
  }
  if (action === "dispatch") {
    if (po.cant_supply) throw conflict(cantSupplyMsg);
    if (past) return noChange(po, dispatchedMsg);
  }
  if (action === "cant-supply") {
    if (po.stage === "transit") throw conflict(dispatchedMsg);
    if (po.stage === "received") throw conflict(`${id} is already received.`);
    if (po.cant_supply)
      return noChange(po, `${id} is already marked as can't supply.`);
  }
  throw conflict(`${id} can't be changed now.`);
}

async function leadDaysFor(
  po: PoHydrated,
): Promise<{ name: string; days: number }> {
  const supplier = po.supplier_id ? await findSupplierById(po.supplier_id.toString()) : null;
  return {
    name: supplier?.name ?? "the supplier",
    days: supplier?.lead_days ?? DEFAULT_LEAD_DAYS,
  };
}

function todayUtc(): number {
  return Math.floor(Date.now() / DAY_MS) * DAY_MS;
}

async function resolveExpected(
  input: PoActionInput,
  po: PoHydrated,
): Promise<{ expectedOn: Date | undefined; supplierName: string }> {
  if (input.action === "approve") {
    const { name, days } = await leadDaysFor(po);
    return {
      expectedOn: new Date(todayUtc() + days * DAY_MS),
      supplierName: name,
    };
  }
  const given = input.expectedOn ? parseDateOnly(input.expectedOn) : undefined;
  return { expectedOn: given, supplierName: "" };
}

function reportTransition(input: PoActionInput, result: PoActionResult): void {
  const action = input.action === "cant-supply" ? "cant_supply" : input.action;
  recordPoTransition(action, result.changed);
  logger.info(
    {
      event: "po.transition",
      id: input.id,
      action,
      changed: result.changed,
      stage: result.purchaseOrder.stage,
    },
    "po.transition",
  );
}

export async function transitionPurchaseOrder(
  input: PoActionInput,
): Promise<PoActionResult> {
  const result = await applyTransition(input);
  reportTransition(input, result);
  return result;
}

async function applyTransition(input: PoActionInput): Promise<PoActionResult> {
  const scope: PoScope = await scopeFor(input.user);
  const current = await findPoById(input.id, scope);
  if (!current)
    throw new AppError(
      "NOT_FOUND",
      404,
      `Purchase order ${input.id} not found.`,
    );
  if (input.action === "approve" && !current.supplier_id) throw conflict("Pick the vendor before sending this order.");
  const { expectedOn, supplierName } = await resolveExpected(input, current);
  const { cond, set } = buildTransition(input, expectedOn);
  const updated = await updatePoIf(input.id, scope, cond, set);
  if (updated)
    return {
      purchaseOrder: toPurchaseOrderDto(updated),
      changed: true,
      message: successMessage(input.action, input.id, updated, supplierName),
    };
  const latest = await findPoById(input.id, scope);
  if (!latest)
    throw new AppError(
      "NOT_FOUND",
      404,
      `Purchase order ${input.id} not found.`,
    );
  return classifyMiss(input.action, latest);
}
