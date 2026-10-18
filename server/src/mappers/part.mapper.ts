import type { HydratedDocument } from "mongoose";

import type { PartDoc } from "../models/Part.js";
import type { LabelPart } from "../types/label.types.js";
import type {
  CreatePartInput,
  GstRate,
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
  if (obj.department != null) dto.department = obj.department;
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
  if (obj.brand != null) dto.brand = obj.brand;
  if (obj.description != null) dto.description = obj.description;
  if (obj.sub_category != null) dto.subCategory = obj.sub_category;
  if (obj.compatible != null) dto.compatible = obj.compatible;
  if (obj.hsn != null) dto.hsn = obj.hsn;
  if (obj.gst_rate != null) dto.gstRate = obj.gst_rate as GstRate;
  if (obj.unit != null) dto.unit = obj.unit;
  if (obj.pack_size != null) dto.packSize = obj.pack_size;
  if (obj.max_stock != null) dto.maxStock = obj.max_stock;
  if (obj.bin != null) dto.bin = obj.bin;
  if (obj.supplier_part_no != null) dto.supplierPartNo = obj.supplier_part_no;
  if (obj.moq != null) dto.moq = obj.moq;
  if (obj.image_ids != null) dto.imageIds = obj.image_ids.map(String);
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
    department: input.department,
    machine: input.machine,
    rack: input.rack,
    lead_days: input.leadDays,
    min_stock: input.minStock,
    life_days: input.lifeDays,
    criticality: input.criticality,
    tracking: input.tracking,
    supplier_id: input.supplierId,
    supplier_ids: input.supplierIds,
    ...(input.price === undefined
      ? {}
      : { price: input.price.toFixed(2), price_source: "Entered", price_at: new Date() }),
    brand: input.brand,
    description: input.description,
    sub_category: input.subCategory,
    compatible: input.compatible,
    hsn: input.hsn,
    gst_rate: input.gstRate,
    unit: input.unit,
    pack_size: input.packSize,
    max_stock: input.maxStock,
    bin: input.bin,
    supplier_part_no: input.supplierPartNo,
    moq: input.moq,
    image_ids: input.imageIds,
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
  department: "department",
  machine: "machine",
  rack: "rack",
  leadDays: "lead_days",
  minStock: "min_stock",
  lifeDays: "life_days",
  criticality: "criticality",
  tracking: "tracking",
  supplierId: "supplier_id",
  supplierIds: "supplier_ids",
  brand: "brand",
  description: "description",
  subCategory: "sub_category",
  compatible: "compatible",
  hsn: "hsn",
  gstRate: "gst_rate",
  unit: "unit",
  packSize: "pack_size",
  maxStock: "max_stock",
  bin: "bin",
  supplierPartNo: "supplier_part_no",
  moq: "moq",
  imageIds: "image_ids",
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
