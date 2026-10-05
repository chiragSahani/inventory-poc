import type { PoLine, PoStage, PoStatus, PoTotals } from "../types/purchase-order.types.js";

const money = (n: number): number => Math.round(n * 100) / 100;

export function poTotals(lines: PoLine[]): PoTotals {
  let subtotal = 0;
  let gst = 0;
  for (const l of lines) {
    const base = l.qty * (l.rate ?? 0);
    subtotal += base;
    gst += (base * (l.gstRate ?? 0)) / 100;
  }
  return { subtotal: money(subtotal), gst: money(gst), total: money(subtotal + gst) };
}

interface StatusInput {
  stage: PoStage;
  cancelled: boolean;
  lines: { qty: number; receivedQty: number }[];
}

export function poStatus(po: StatusInput): PoStatus {
  if (po.cancelled) return "cancelled";
  if (po.stage === "received") return "received";
  if (po.stage === "draft") return "draft";
  return po.lines.some((l) => l.receivedQty > 0) ? "partly" : "sent";
}

/** Overdue: sent or partly received, and the expected date has gone by. */
export const isOverdue = (status: PoStatus, expectedOn: string | undefined, today: string): boolean =>
  (status === "sent" || status === "partly") && expectedOn !== undefined && expectedOn < today;

export const isFullyReceived = (lines: { qty: number; receivedQty: number }[]): boolean =>
  lines.length > 0 && lines.every((l) => l.receivedQty >= l.qty);

export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  partly: "Partly received",
  received: "Received",
  cancelled: "Cancelled",
};
