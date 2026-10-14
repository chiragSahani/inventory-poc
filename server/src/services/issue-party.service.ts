import type { DbSession } from "../lib/db.js";
import { findActiveCustomerById } from "../repositories/customer.repository.js";
import { findPoById } from "../repositories/purchase-order.repository.js";
import { findSupplierById } from "../repositories/supplier.repository.js";
import type { CreateIssueRequestInput } from "../types/issue-request.types.js";
import { AppError } from "../util/app-error.js";

/** Who the parts go to (customer) or come from (vendor), as stored on the request and its stock move. */
export interface Party {
  customer_id?: string;
  supplier_id?: string;
}

export interface ResolvedParty {
  party: Party;
  name?: string;
}

function bad(message: string): AppError {
  return new AppError("VALIDATION_ERROR", 400, message);
}

async function resolveCustomer(id: string | undefined, session: DbSession): Promise<ResolvedParty> {
  if (id === undefined) return { party: {} };
  const customer = await findActiveCustomerById(id, session);
  if (!customer) throw new AppError("NOT_FOUND", 404, "Customer not found.");
  return { party: { customer_id: customer.id as string }, name: customer.name };
}

async function resolveVendor(input: CreateIssueRequestInput, session: DbSession): Promise<ResolvedParty> {
  const po = input.ref ? await findPoById(input.ref, { supplierId: null }, session) : null;
  if (po) {
    if (!po.supplier_id) throw bad("This order has no vendor yet. Ask the owner to pick one.");
    const fromOrder = po.supplier_id.toString();
    if (input.supplierId && input.supplierId !== fromOrder) throw bad("This order is from a different vendor.");
    return { party: { supplier_id: fromOrder } };
  }
  if (!input.supplierId) {
    if (input.requireVendor) throw bad("Choose the vendor this came from.");
    return { party: {} };
  }
  const vendor = await findSupplierById(input.supplierId, session);
  if (!vendor) throw new AppError("NOT_FOUND", 404, "Vendor not found.");
  return { party: { supplier_id: vendor.id as string } };
}

export async function resolveParty(input: CreateIssueRequestInput, session: DbSession): Promise<ResolvedParty> {
  if (input.kind === "receive") return resolveVendor(input, session);
  return resolveCustomer(input.customerId, session);
}

export function partyOf(req: { customer_id?: { toString(): string } | null; supplier_id?: { toString(): string } | null }): Party {
  return {
    ...(req.customer_id ? { customer_id: req.customer_id.toString() } : {}),
    ...(req.supplier_id ? { supplier_id: req.supplier_id.toString() } : {}),
  };
}
