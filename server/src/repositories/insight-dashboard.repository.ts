import { IssueRequest } from "../models/IssueRequest.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { Supplier } from "../models/Supplier.js";

export interface IssueMove {
  sku: string;
  qty: number;
  created_at: Date;
  ref?: string;
}

// Issues, and the reversals that undo them, since a date.
export async function loadIssueMoves(since: Date, sku?: string): Promise<IssueMove[]> {
  const filter: Record<string, unknown> = { type: { $in: ["issue", "reversal"] }, created_at: { $gte: since } };
  if (sku) filter.sku = sku;
  return StockMove.find(filter, { sku: 1, qty: 1, created_at: 1, ref: 1 }).lean<IssueMove[]>();
}

export interface RequestInfo {
  mechanic: string;
  machine: string;
}

// Who asked, and for which machine, for the requests that issues point at.
export async function requestInfo(ids: string[]): Promise<Map<string, RequestInfo>> {
  if (ids.length === 0) return new Map();
  const rows = await IssueRequest.find({ _id: { $in: ids } }, { requested_by_name: 1, machine: 1 }).lean<
    { _id: string; requested_by_name?: string; machine?: string }[]
  >();
  return new Map(rows.map((r) => [r._id, { mechanic: r.requested_by_name ?? "Unknown", machine: r.machine ?? "" }]));
}

export async function requestFilterOptions(): Promise<{ mechanics: string[]; machines: string[] }> {
  const [mechanics, machines]: unknown[][] = await Promise.all([
    IssueRequest.distinct("requested_by_name"),
    IssueRequest.distinct("machine"),
  ]);
  const clean = (xs: unknown[]): string[] => xs.map(String).filter(Boolean).sort((a, b) => a.localeCompare(b));
  return { mechanics: clean(mechanics), machines: clean(machines) };
}

export async function pendingRequestStats(): Promise<{ waiting: number; oldestAt: Date | null }> {
  const [row] = await IssueRequest.aggregate<{ n: number; oldest: Date }>([
    { $match: { status: "pending" } },
    { $group: { _id: null, n: { $sum: 1 }, oldest: { $min: "$created_at" } } },
  ]);
  return { waiting: row?.n ?? 0, oldestAt: row?.oldest ?? null };
}

export async function reservedQty(sku: string): Promise<number> {
  const [row] = await IssueRequest.aggregate<{ qty: number }>([
    { $match: { sku, status: "pending" } },
    { $group: { _id: null, qty: { $sum: "$qty" } } },
  ]);
  return row?.qty ?? 0;
}

export interface PurchaseRow {
  _id: string;
  stage: string;
  supplier_id?: { toString(): string };
  lines: { sku: string; qty: number }[];
  ordered_at?: Date;
  received_at?: Date;
  expected_on?: Date;
  created_at: Date;
}

export async function purchasesForSku(sku: string): Promise<{ orders: PurchaseRow[]; suppliers: Map<string, string> }> {
  const orders = await PurchaseOrder.find({ "lines.sku": sku }).sort({ created_at: -1 }).limit(50).lean<PurchaseRow[]>();
  const ids = [...new Set(orders.flatMap((o) => (o.supplier_id ? [o.supplier_id.toString()] : [])))];
  const suppliers = await Supplier.find({ _id: { $in: ids } }, { name: 1 }).lean<{ _id: { toString(): string }; name: string }[]>();
  return { orders, suppliers: new Map(suppliers.map((s) => [s._id.toString(), s.name])) };
}
