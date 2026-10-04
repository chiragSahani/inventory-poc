import type { HydratedDocument } from "mongoose";

import type { PartDoc } from "../models/Part.js";
import type { LabelPart } from "../types/label.types.js";
import type {
  CreatePartInput,
  PartDto,
  PartInsertDoc,
  PartPatch,
  UpdatePartInput,
} from "../types/part.types.js";
import type { MoveInsertDoc } from "../types/stock-move.types.js";

// A part can have several vendors. The older single supplier counts as one of them.
function vendorIds(obj: { supplier_id?: unknown; supplier_ids?: unknown[] | null }): string[] {
  const all = [...(obj.supplier_ids ?? []), ...(obj.supplier_id ? [obj.supplier_id] : [])].map(String);
  return [...new Set(all)];
}

export function toPartDto(doc: HydratedDocument<PartDoc>): PartDto {
  const obj = doc.toObject();
  const dto: PartDto = { sku: obj._id, name: obj.name };
  if (obj.part_no != null) dto.partNo = obj.part_no;
  if (obj.category != null) dto.category = obj.category;
  if (obj.machine != null) dto.machine = obj.machine;
  if (obj.rack != null) dto.rack = obj.rack;
  if (obj.lead_days != null) dto.leadDays = obj.lead_days;
  if (obj.min_stock != null) dto.minStock = obj.min_stock;
  if (obj.life_days != null) dto.lifeDays = obj.life_days;
  if (obj.criticality != null) dto.criticality = obj.criticality;
  if (obj.tracking != null) dto.tracking = obj.tracking;
  if (obj.price != null) dto.price = Number(obj.price.toString());
  if (obj.price_source != null) dto.priceSource = obj.price_source;
  if (obj.supplier_id != null) dto.supplierId = obj.supplier_id.toString();
  dto.supplierIds = vendorIds(obj);
  if (obj.printed_at != null) dto.printedAt = obj.printed_at.toISOString();
  return dto;
}

export function toPartInsertDoc(
  input: CreatePartInput,
  sku: string,
): PartInsertDoc {
  return {
    _id: sku,
    name: input.name,
    part_no: input.partNo,
    category: input.category,
    machine: input.machine,
    rack: input.rack,
    lead_days: input.leadDays,
    min_stock: input.minStock,
    life_days: input.lifeDays,
    criticality: input.criticality,
    tracking: input.tracking,
    supplier_id: input.supplierId,
    supplier_ids: input.supplierIds,
  };
}

export function formatPartCode(n: number): string {
  return `SP-${String(n).padStart(4, "0")}`;
}

export function toCreateOpeningMove(
  sku: string,
  qty: number,
  userId: string,
): MoveInsertDoc {
  return { sku, qty, type: "opening", ref: "Opening stock", by_user: userId };
}

export function toLabelPart(doc: HydratedDocument<PartDoc>): LabelPart {
  const obj = doc.toObject();
  const part: LabelPart = { sku: obj._id, name: obj.name };
  if (obj.part_no != null) part.partNo = obj.part_no;
  if (obj.rack != null) part.rack = obj.rack;
  return part;
}

const PATCH_FIELDS = {
  name: "name",
  partNo: "part_no",
  category: "category",
  machine: "machine",
  rack: "rack",
  leadDays: "lead_days",
  minStock: "min_stock",
  lifeDays: "life_days",
  criticality: "criticality",
  tracking: "tracking",
  supplierId: "supplier_id",
  supplierIds: "supplier_ids",
} as const;

export function toPartPatch(
  input: UpdatePartInput,
  priceAt: Date | null,
): PartPatch {
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  for (const [key, column] of Object.entries(PATCH_FIELDS)) {
    const value = input[key as keyof typeof PATCH_FIELDS];
    if (value === undefined) continue;
    if (value === null) unset[column] = 1;
    else set[column] = value;
  }
  if (input.price !== undefined && priceAt !== null) {
    set.price = input.price.toFixed(2);
    set.price_source = "Entered";
    set.price_at = priceAt;
  }
  return { set, unset };
}
