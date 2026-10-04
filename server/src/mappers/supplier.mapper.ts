import type { HydratedDocument } from "mongoose";

import type { SupplierDoc } from "../models/Supplier.js";
import type {
  CreateSupplierInput,
  SupplierDto,
  SupplierInsertDoc,
  SupplierSetDoc,
  UpdateSupplierInput,
} from "../types/supplier.types.js";

export function toSupplierDto(doc: HydratedDocument<SupplierDoc>): SupplierDto {
  const obj = doc.toObject();
  const dto: SupplierDto = {
    id: obj._id.toString(),
    name: obj.name,
    leadDays: obj.lead_days ?? 7,
    blacklisted: obj.blacklisted ?? false,
    createdAt: obj.created_at.toISOString(),
  };
  if (obj.wa_phone != null) dto.waPhone = obj.wa_phone;
  if (obj.gstin != null) dto.gstin = obj.gstin;
  if (obj.blacklist_reason != null) dto.blacklistReason = obj.blacklist_reason;
  return dto;
}

export function toSupplierInsertDoc(
  input: CreateSupplierInput,
): SupplierInsertDoc {
  return {
    name: input.name,
    wa_phone: input.waPhone,
    gstin: input.gstin,
    lead_days: input.leadDays,
  };
}

export function toSupplierSetDoc(input: UpdateSupplierInput): SupplierSetDoc {
  const set: SupplierSetDoc = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.waPhone !== undefined) set.wa_phone = input.waPhone;
  if (input.gstin !== undefined) set.gstin = input.gstin;
  if (input.leadDays !== undefined) set.lead_days = input.leadDays;
  if (input.blacklisted !== undefined) {
    set.blacklisted = input.blacklisted;
    set.blacklist_reason = input.blacklisted ? (input.blacklistReason ?? null) : null;
    set.blacklisted_at = input.blacklisted ? new Date() : null;
  }
  return set;
}
