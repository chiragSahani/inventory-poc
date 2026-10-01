import type { HydratedDocument } from "mongoose";

import type { PartDoc } from "../models/Part.js";
import type {
  CreatePartInput,
  PartDto,
  PartInsertDoc,
} from "../types/part.types.js";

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
  return dto;
}

export function toPartInsertDoc(input: CreatePartInput): PartInsertDoc {
  return {
    _id: input.sku,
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
  };
}

export function formatPartCode(n: number): string {
  return `SP-${String(n).padStart(4, "0")}`;
}
