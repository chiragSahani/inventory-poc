import { Types } from "mongoose";

import { findPartById } from "../repositories/part.repository.js";
import {
  findOpenReorder,
  findReorderStatus,
  insertReorder,
  listReorders as listRows,
  transitionReorder,
  type ReorderRow,
} from "../repositories/reorder.repository.js";
import { sumQtyBySku } from "../repositories/stock-move.repository.js";
import type {
  CreateReorderInput,
  ReorderDto,
  ReorderStatus,
} from "../types/reorder.types.js";
import { AppError } from "../util/app-error.js";

// A starting point, not a forecast: enough to bring the part back up to twice its reorder level.
export function suggestedQty(minStock: number | null, onHand: number): number {
  return Math.max(1, (minStock ?? 0) * 2 - onHand);
}

function toDto(r: ReorderRow): ReorderDto {
  const dto: ReorderDto = {
    id: r._id.toString(),
    sku: r.sku,
    partName: r.part_name ?? r.sku,
    qty: r.qty,
    status: r.status,
    requestedBy: r.requested_by.toString(),
    requestedByName: r.requester ?? "Unknown",
    onHand: r.on_hand,
    reorderAt: r.min_stock ?? null,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
  if (r.note != null) dto.note = r.note;
  return dto;
}

async function load(id: Types.ObjectId | string): Promise<ReorderDto> {
  const [row] = await listRows({ _id: new Types.ObjectId(id) });
  if (!row) throw new AppError("NOT_FOUND", 404, "Reorder request not found.");
  return toDto(row);
}

export async function createReorder(
  input: CreateReorderInput,
): Promise<{ reorder: ReorderDto; created: boolean }> {
  const part = await findPartById(input.sku);
  if (!part) throw new AppError("NOT_FOUND", 404, "Part not found.");
  const existing = await findOpenReorder(input.sku);
  if (existing) return { reorder: await load(existing._id), created: false };

  const qty =
    input.qty ?? suggestedQty(part.min_stock ?? null, await sumQtyBySku(input.sku));
  try {
    const made = await insertReorder({
      sku: input.sku,
      qty,
      note: input.note,
      requested_by: input.userId,
    });
    return { reorder: await load(made._id), created: true };
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    const raced = await findOpenReorder(input.sku);
    if (!raced) throw err;
    return { reorder: await load(raced._id), created: false };
  }
}

export async function listReorders(status: ReorderStatus): Promise<ReorderDto[]> {
  return (await listRows({ status })).map(toDto);
}

const FROM: Record<"ordered" | "dismissed", ReorderStatus[]> = {
  ordered: ["open"],
  dismissed: ["open", "ordered"],
};

export async function setReorderStatus(
  id: string,
  to: "ordered" | "dismissed",
): Promise<ReorderDto> {
  const current = await findReorderStatus(id);
  if (!current) throw new AppError("NOT_FOUND", 404, "Reorder request not found.");
  if (!(await transitionReorder(id, FROM[to], to)))
    throw new AppError(
      "REORDER_STATE",
      409,
      `This request is already ${current}.`,
    );
  return load(id);
}
