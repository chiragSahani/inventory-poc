import type { HydratedDocument } from "mongoose";

import type { StockMoveDoc } from "../models/StockMove.js";
import type { StockMoveDto } from "../types/stock-move.types.js";

export function toStockMoveDto(
  doc: HydratedDocument<StockMoveDoc>,
): StockMoveDto {
  const obj = doc.toObject();
  const dto: StockMoveDto = {
    id: String(obj._id),
    sku: obj.sku,
    qty: obj.qty,
    type: obj.type,
    createdAt: obj.created_at.toISOString(),
  };
  if (obj.ref != null) dto.ref = obj.ref;
  if (obj.unit_cost != null) dto.unitCost = Number(obj.unit_cost.toString());
  if (obj.by_user != null) dto.byUser = obj.by_user.toString();
  return dto;
}
