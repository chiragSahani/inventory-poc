import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import type { DbSession } from "../lib/db.js";
import { Customer, type CustomerDoc } from "../models/Customer.js";
import type { CreateCustomerInput, UpdateCustomerInput } from "../types/customer.types.js";
import { escapeRegex } from "../util/regex.util.js";

type CustomerHydrated = HydratedDocument<CustomerDoc>;

export async function insertCustomer(input: CreateCustomerInput): Promise<CustomerHydrated> {
  const [created] = await Customer.create([input]);
  return created;
}

export async function findActiveCustomerById(id: string, session?: DbSession): Promise<CustomerHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return Customer.findOne({ _id: id, active: true }).session(session ?? null);
}

export async function listCustomers(
  q: string | undefined,
  page: number,
  limit: number,
): Promise<{ docs: CustomerHydrated[]; total: number }> {
  const rx = q ? { $regex: escapeRegex(q), $options: "i" } : undefined;
  const filter = rx ? { active: true, $or: [{ name: rx }, { phone: rx }] } : { active: true };
  const [docs, total] = await Promise.all([
    Customer.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Customer.countDocuments(filter),
  ]);
  return { docs, total };
}

export async function updateCustomer(id: string, set: UpdateCustomerInput): Promise<CustomerHydrated | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return Customer.findOneAndUpdate({ _id: id, active: true }, { $set: set }, { new: true });
}

export async function deactivateCustomer(id: string): Promise<boolean> {
  if (!isObjectIdOrHexString(id)) return false;
  const res = await Customer.updateOne({ _id: id, active: true }, { $set: { active: false } });
  return res.modifiedCount === 1;
}
