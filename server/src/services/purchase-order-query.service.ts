import { toPurchaseOrderDto } from "../mappers/purchase-order.mapper.js";
import {
  findPoById,
  listPos as listPosInDb,
} from "../repositories/purchase-order.repository.js";
import { listPartOptions } from "../repositories/part.repository.js";
import { findUserById } from "../repositories/user.repository.js";
import type { AuthUser } from "../types/auth.types.js";
import type {
  ListPurchaseOrdersQuery,
  PoScope,
  PurchaseOrderDto,
} from "../types/purchase-order.types.js";
import { AppError } from "../util/app-error.js";

export async function scopeFor(user: AuthUser): Promise<PoScope> {
  if (user.role !== "supplier") return { supplierId: null };
  const doc = await findUserById(user.sub);
  if (!doc || !doc.active || !doc.supplier_id)
    throw new AppError("FORBIDDEN", 403, "You don't have access to this.");
  return { supplierId: doc.supplier_id.toString() };
}

export async function getPo(
  id: string,
  user: AuthUser,
): Promise<PurchaseOrderDto> {
  const doc = await findPoById(id, await scopeFor(user));
  if (!doc)
    throw new AppError("NOT_FOUND", 404, `Purchase order ${id} not found.`);
  return toPurchaseOrderDto(doc);
}

export async function listPos(
  user: AuthUser,
  query: ListPurchaseOrdersQuery,
): Promise<{ items: PurchaseOrderDto[]; total: number }> {
  const { docs, total } = await listPosInDb(
    await scopeFor(user),
    query.stage,
    query.page,
    query.limit,
  );
  return { items: docs.map(toPurchaseOrderDto), total };
}

/** Every part, by name, for the order form's part picker. */
export async function partOptions(): Promise<{ id: string; name: string; partNo: string | null }[]> {
  return (await listPartOptions()).map((p) => ({ id: p._id, name: p.name, partNo: p.part_no ?? null }));
}
