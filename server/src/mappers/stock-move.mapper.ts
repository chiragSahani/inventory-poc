import { Document, type HydratedDocument, type Types } from "mongoose";

import type { StockMoveDoc } from "../models/StockMove.js";
import type { StockMoveDto } from "../types/stock-move.types.js";

export type StockMoveLean = StockMoveDoc & { _id: Types.ObjectId };

export function toStockMoveDto(
  doc: HydratedDocument<StockMoveDoc> | StockMoveLean,
): StockMoveDto {
  const obj = doc instanceof Document ? doc.toObject() : doc;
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
