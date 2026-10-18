import type { DbSession } from "../lib/db.js";
import type { Department } from "../lib/departments.js";
import { findPoById } from "../repositories/purchase-order.repository.js";
import { findSupplierById } from "../repositories/supplier.repository.js";
import type { CreateIssueRequestInput } from "../types/issue-request.types.js";
import { AppError } from "../util/app-error.js";

/** Where the parts go (department) or come from (vendor), as stored on the request and its stock move. */
export interface Party {
  department?: Department;
  supplier_id?: string;
}

export interface ResolvedParty {
  party: Party;
  name?: string;
}

function bad(message: string): AppError {
  return new AppError("VALIDATION_ERROR", 400, message);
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
  return input.department ? { party: { department: input.department }, name: input.department } : { party: {} };
}

export function partyOf(req: { department?: Department | null; supplier_id?: { toString(): string } | null }): Party {
  return {
    ...(req.department ? { department: req.department } : {}),
    ...(req.supplier_id ? { supplier_id: req.supplier_id.toString() } : {}),
  };
}
