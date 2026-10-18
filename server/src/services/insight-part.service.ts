import { DAY_MS } from "../lib/intelligence/types.js";
import { loadIssueMoves, purchasesForSku, requestInfo } from "../repositories/insight-dashboard.repository.js";
import { loadMoves } from "../repositories/insight.repository.js";
import { findPartById } from "../repositories/part.repository.js";
import type { PartHistoryDto, PartPurchaseDto } from "../types/insight.types.js";
import { AppError } from "../util/app-error.js";

const DAYS = 90;
const dayKey = (d: Date): string => d.toISOString().slice(0, 10);
const requestId = (ref?: string): string | null => /^(R-[A-Za-z0-9]+)/.exec(ref ?? "")?.[1] ?? null;

async function mustExist(sku: string): Promise<void> {
  if (!(await findPartById(sku))) throw new AppError("NOT_FOUND", 404, "Part not found.");
}

// On hand at the end of each of the last 90 days, and who the part went to.
export async function getPartHistory(sku: string, now: Date = new Date()): Promise<PartHistoryDto> {
  await mustExist(sku);
  const since = new Date(now.getTime() - DAYS * DAY_MS);
  const [moves, issues] = await Promise.all([loadMoves([sku]), loadIssueMoves(since, sku)]);
  const ordered = [...moves].sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
  const levels: PartHistoryDto["levels"] = [];
  let balance = 0;
  let i = 0;
  for (let d = DAYS - 1; d >= 0; d--) {
    const end = new Date(now.getTime() - d * DAY_MS);
    while (i < ordered.length && ordered[i]!.created_at <= end) balance += ordered[i++]!.qty;
    levels.push({ date: dayKey(end), onHand: balance });
  }
  const info = await requestInfo([...new Set(issues.flatMap((m) => requestId(m.ref) ?? []))]);
  const byMechanic = new Map<string, number>();
  for (const m of issues) {
    const who = info.get(requestId(m.ref) ?? "")?.mechanic ?? "Not recorded";
    byMechanic.set(who, (byMechanic.get(who) ?? 0) - m.qty);
  }
  return {
    levels,
    usageByMechanic: [...byMechanic].filter(([, units]) => units > 0).map(([name, units]) => ({ name, units })).sort((a, b) => b.units - a.units),
  };
}

export async function getPartPurchases(sku: string): Promise<PartPurchaseDto[]> {
  await mustExist(sku);
  const { orders, suppliers } = await purchasesForSku(sku);
  return orders.map((o) => ({
    id: o._id,
    stage: o.stage,
    supplier: o.supplier_id ? (suppliers.get(o.supplier_id.toString()) ?? "Unknown supplier") : "No vendor yet",
    qty: o.lines.find((l) => l.sku === sku)?.qty ?? 0,
    orderedAt: o.ordered_at ? o.ordered_at.toISOString() : null,
    receivedAt: o.received_at ? o.received_at.toISOString() : null,
    leadDays: o.ordered_at && o.received_at ? Math.round((o.received_at.getTime() - o.ordered_at.getTime()) / DAY_MS) : null,
  }));
}
