import type { HydratedDocument } from "mongoose";

import type { CustomerDoc } from "../models/Customer.js";
import type { CustomerDto } from "../types/customer.types.js";

export function toCustomerDto(doc: HydratedDocument<CustomerDoc>): CustomerDto {
  const obj = doc.toObject();
  const dto: CustomerDto = { id: obj._id.toString(), name: obj.name, createdAt: obj.created_at.toISOString() };
  if (obj.phone != null) dto.phone = obj.phone;
  if (obj.email != null) dto.email = obj.email;
  if (obj.gstin != null) dto.gstin = obj.gstin;
  if (obj.address != null) dto.address = obj.address;
  if (obj.notes != null) dto.notes = obj.notes;
  return dto;
}
