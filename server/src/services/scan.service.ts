import { withTransaction } from "../lib/db.js";
import { findPartByCode } from "../repositories/part.repository.js";
import { listPendingForSku } from "../repositories/issue-request.repository.js";
import {
  findMoveById,
  insertMove,
  sumQtyBySku,
} from "../repositories/stock-move.repository.js";
import { listActiveByRole } from "../repositories/user.repository.js";
import type { MechanicDto, ScanPartDto, UndoMoveResult } from "../types/scan.types.js";
import { syncPoReceipts } from "./purchase-order-flow.service.js";
import { AppError } from "../util/app-error.js";
import { UNDO_WINDOW_MS } from "./issue-request-undo.service.js";

export async function lookupPartByCode(raw: string): Promise<ScanPartDto> {
  const code = raw.trim();
  const part = code ? await findPartByCode(code) : null;
  if (!part) throw new AppError("NOT_FOUND", 404, `No part has the code ${code}.`);
  const sku = String(part._id);
  const [onHand, pending] = await Promise.all([
    sumQtyBySku(sku),
    listPendingForSku(sku),
  ]);
  return {
    sku,
    name: part.name,
    rack: part.rack ?? null,
    category: part.category ?? null,
    onHand,
    reorderAt: part.min_stock ?? null,
    tracking: part.tracking ?? "bulk",
    pendingRequests: pending.map((r) => ({
      id: r._id,
      mechanic: r.mechanic ?? "Unknown",
      qty: r.qty,
    })),
  };
}

export async function listMechanics(): Promise<MechanicDto[]> {
  const users = await listActiveByRole("mechanic");
  return users.map((u) => ({ id: u._id.toString(), name: u.name }));
}

const tooLate = (): AppError =>
  new AppError("UNDO_EXPIRED", 409, "It's too late to undo this one.");

// Reverses a receive the caller just recorded. The ledger is append-only, so this adds a "reversal" move.
export async function undoReceive(
  sku: string,
  moveId: string,
  userId: string,
): Promise<UndoMoveResult> {
  return withTransaction(async (session) => {
    const move = await findMoveById(moveId, session);
    if (!move || move.sku !== sku)
      throw new AppError("NOT_FOUND", 404, "Movement not found.");
    const fresh = Date.now() - move.created_at.getTime() <= UNDO_WINDOW_MS;
    if (move.type !== "receive" || move.by_user?.toString() !== userId || !fresh)
      throw tooLate();
    if ((await sumQtyBySku(sku, session)) - move.qty < 0)
      throw new AppError(
        "NOT_ENOUGH_STOCK",
        409,
        "Some of this has already been issued, so it can't be undone.",
      );
    try {
      await insertMove(
        {
          sku,
          qty: -move.qty,
          type: "reversal",
          ref: `undo of ${moveId}`,
          by_user: userId,
          reverses: moveId,
        },
        session,
      );
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw tooLate();
      throw err;
    }
    if (move.ref && /^PO-\d+$/.test(move.ref)) await syncPoReceipts(move.ref, session, true);
    const onHand = await sumQtyBySku(sku, session);
    return { id: moveId, sku, onHand, message: "Undone." };
  });
}
