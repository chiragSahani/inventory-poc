import { withTransaction } from "../lib/db.js";
import { logger } from "../lib/logger.js";
import { csvCell } from "../lib/report/export.js";
import { accuracyPct, dueClasses, varianceValue, type AbcClass, type DueClass } from "../lib/stock-count.js";
import { Part } from "../models/Part.js";
import { PartInsight } from "../models/PartInsight.js";
import { StockCount, type StockCountDoc } from "../models/StockCount.js";
import { bumpCounter } from "../repositories/counter.repository.js";
import { findPartsByIds } from "../repositories/part.repository.js";
import { insertMove, sumQtyBySku } from "../repositories/stock-move.repository.js";
import { AppError } from "../util/app-error.js";
import { escapeRegex } from "../util/regex.util.js";
import { partCost } from "./stock.service.js";

export type ScopeType = "location" | "category" | "abc" | "random";
export interface CreateCountInput {
  scope: { type: ScopeType; value?: string };
  name?: string;
}

const MAX_PARTS = 500;
const RANDOM_PARTS = 20;
type Doc = StockCountDoc & { _id: string; created_at: Date };

export interface CountLineDto {
  sku: string;
  name: string;
  rack?: string;
  bin?: string;
  counted: number | null;
  countedAt?: string;
  /** Only once the part is counted. */
  expected?: number;
  variance?: number;
  valueDelta?: number;
}

export interface CountDto {
  id: string;
  name: string;
  scope: { type: ScopeType; value?: string };
  status: StockCountDoc["status"];
  createdAt: string;
  approvedAt?: string;
  lineCount: number;
  countedCount: number;
  accuracyPct: number | null;
  varianceNet?: number;
  varianceGross?: number;
}

export interface CountDetailDto extends CountDto {
  lines: CountLineDto[];
}

const sameWord = (v: string): RegExp => new RegExp(`^${escapeRegex(v)}$`, "i");

async function pickSkus(scope: CreateCountInput["scope"]): Promise<string[]> {
  const value = scope.value?.trim();
  if (scope.type !== "random" && !value) throw new AppError("VALIDATION_ERROR", 400, "Say which location, category or class to count.");
  if (scope.type === "random") {
    const rows = await Part.aggregate<{ _id: string }>([{ $sample: { size: RANDOM_PARTS } }, { $project: { _id: 1 } }]);
    return rows.map((r) => r._id);
  }
  if (scope.type === "abc") {
    const rows = await PartInsight.find({ abc: value }, { _id: 1 }).limit(MAX_PARTS + 1).lean<{ _id: string }[]>();
    return rows.map((r) => r._id);
  }
  const filter = scope.type === "category" ? { category: sameWord(value as string) } : { $or: [{ rack: sameWord(value as string) }, { bin: sameWord(value as string) }] };
  return (await Part.find(filter, { _id: 1 }).limit(MAX_PARTS + 1).lean<{ _id: string }[]>()).map((r) => r._id);
}

const label: Record<ScopeType, (v?: string) => string> = {
  location: (v) => `Location ${v}`,
  category: (v) => `Category ${v}`,
  abc: (v) => `Class ${v} parts`,
  random: () => "Random 20 parts",
};

export async function createCount(input: CreateCountInput, userId: string): Promise<CountDto> {
  const skus = await pickSkus(input.scope);
  if (skus.length === 0) throw new AppError("NO_PARTS", 400, "No parts match that. Pick another location, category or class.");
  if (skus.length > MAX_PARTS) throw new AppError("TOO_MANY_PARTS", 400, `That is more than ${MAX_PARTS} parts. Count a smaller area.`);
  const seq = await bumpCounter("count_seq");
  const id = `CNT-${String(seq).padStart(3, "0")}`;
  const stamp = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const doc = await StockCount.create({
    _id: id,
    name: input.name?.trim() || `${label[input.scope.type](input.scope.value)} · ${stamp}`,
    scope_type: input.scope.type,
    scope_value: input.scope.value?.trim(),
    lines: skus.sort().map((sku) => ({ sku })),
    created_by: userId,
  });
  return toDto(doc as unknown as Doc);
}

function toDto(d: Doc): CountDto {
  const counted = d.lines.filter((l) => l.counted != null);
  return {
    id: d._id,
    name: d.name,
    scope: { type: d.scope_type, ...(d.scope_value ? { value: d.scope_value } : {}) },
    status: d.status,
    createdAt: d.created_at.toISOString(),
    ...(d.approved_at ? { approvedAt: d.approved_at.toISOString() } : {}),
    lineCount: d.lines.length,
    countedCount: counted.length,
    accuracyPct: d.accuracy_pct ?? accuracyPct(counted.map((l) => ({ counted: l.counted as number, expected: l.expected as number }))),
    ...(d.variance_net != null ? { varianceNet: d.variance_net, varianceGross: d.variance_gross ?? 0 } : {}),
  };
}

async function find(id: string): Promise<Doc> {
  const d = await StockCount.findById(id);
  if (!d) throw new AppError("NOT_FOUND", 404, "Stock count not found.");
  return d as unknown as Doc;
}

export async function listCounts(): Promise<{ items: CountDto[]; due: DueClass[] }> {
  const docs = (await StockCount.find().sort({ created_at: -1 }).limit(100)) as unknown as Doc[];
  const approved = docs.filter((d) => d.status === "approved" && d.scope_type === "abc" && d.approved_at);
  const last: Partial<Record<AbcClass, Date>> = {};
  for (const d of approved) {
    const c = d.scope_value as AbcClass;
    if ((c === "A" || c === "B" || c === "C") && (!last[c] || (d.approved_at as Date) > (last[c] as Date))) last[c] = d.approved_at as Date;
  }
  return { items: docs.map(toDto), due: dueClasses(last, new Date()) };
}

export async function getCount(id: string): Promise<CountDetailDto> {
  const d = await find(id);
  const parts = await findPartsByIds(d.lines.map((l) => l.sku));
  const byId = new Map(parts.map((p) => [String(p._id), p]));
  const lines: CountLineDto[] = d.lines.map((l) => {
    const p = byId.get(l.sku);
    const done = l.counted != null && l.expected != null;
    return {
      sku: l.sku,
      name: p?.name ?? l.sku,
      ...(p?.rack ? { rack: p.rack } : {}),
      ...(p?.bin ? { bin: p.bin } : {}),
      counted: l.counted ?? null,
      ...(l.counted_at ? { countedAt: l.counted_at.toISOString() } : {}),
      ...(done
        ? {
            expected: l.expected as number,
            variance: (l.counted as number) - (l.expected as number),
            valueDelta: Math.round(((l.counted as number) - (l.expected as number)) * (l.cost ?? 0) * 100) / 100,
          }
        : {}),
    };
  });
  return { ...toDto(d), lines };
}

const conflict = (message: string): AppError => new AppError("COUNT_STATE_CONFLICT", 409, message);

export async function recordCount(id: string, sku: string, counted: number, userId: string): Promise<CountLineDto> {
  const d = await find(id);
  if (d.status !== "open") throw conflict("This count is no longer open.");
  if (!d.lines.some((l) => l.sku === sku)) throw new AppError("NOT_FOUND", 404, `${sku} isn't part of this count.`);
  const expected = await sumQtyBySku(sku);
  const cost = (await partCost(sku)) ?? 0;
  const res = await StockCount.updateOne(
    { _id: id, status: "open", "lines.sku": sku },
    { $set: { "lines.$.counted": counted, "lines.$.expected": expected, "lines.$.cost": cost, "lines.$.counted_by": userId, "lines.$.counted_at": new Date() } },
  );
  if (res.modifiedCount !== 1) throw conflict("This count is no longer open.");
  const line = (await getCount(id)).lines.find((l) => l.sku === sku) as CountLineDto;
  return line;
}

async function setStatus(id: string, from: StockCountDoc["status"][], to: StockCountDoc["status"]): Promise<CountDetailDto> {
  const res = await StockCount.updateOne({ _id: id, status: { $in: from } }, { $set: { status: to } });
  if (res.modifiedCount !== 1) {
    await find(id);
    throw conflict(`This count can't be changed now.`);
  }
  return getCount(id);
}

export const finishCounting = (id: string): Promise<CountDetailDto> => setStatus(id, ["open"], "review");
export const reopenCount = (id: string): Promise<CountDetailDto> => setStatus(id, ["review"], "open");
export const cancelCount = (id: string): Promise<CountDetailDto> => setStatus(id, ["open", "review"], "cancelled");

/** Writes each difference into the ledger as a "count" movement, then closes the count. */
export async function approveCount(id: string, userId: string): Promise<CountDetailDto> {
  await withTransaction(async (session) => {
    const d = (await StockCount.findById(id).session(session)) as unknown as Doc | null;
    if (!d) throw new AppError("NOT_FOUND", 404, "Stock count not found.");
    if (d.status !== "open" && d.status !== "review") throw conflict("This count has already been closed.");
    const counted = d.lines.filter((l) => l.counted != null && l.expected != null);
    if (counted.length === 0) throw conflict("Count at least one part first.");
    for (const l of counted) {
      const delta = (l.counted as number) - (l.expected as number);
      if (delta !== 0) await insertMove({ sku: l.sku, qty: delta, type: "count", ref: `Stock count ${id}`, by_user: userId }, session);
    }
    const rows = counted.map((l) => ({ counted: l.counted as number, expected: l.expected as number, cost: l.cost ?? 0 }));
    const { net, gross } = varianceValue(rows);
    await StockCount.updateOne(
      { _id: id },
      { $set: { status: "approved", approved_by: userId, approved_at: new Date(), accuracy_pct: accuracyPct(rows), variance_net: net, variance_gross: gross } },
      { session },
    );
  });
  logger.info({ event: "count.approved", id }, "count.approved");
  return getCount(id);
}

export async function countSummary(): Promise<{ lastCountAt: string | null; accuracyPct: number | null; open: number }> {
  const [last, open] = await Promise.all([StockCount.findOne({ status: "approved" }).sort({ approved_at: -1 }), StockCount.countDocuments({ status: { $in: ["open", "review"] } })]);
  return { lastCountAt: last?.approved_at?.toISOString() ?? null, accuracyPct: last?.accuracy_pct ?? null, open };
}

export async function countCsv(id: string, withMoney: boolean): Promise<{ filename: string; csv: string }> {
  const d = await getCount(id);
  const rows: (string | number)[][] = [["Code", "Part", "Rack", "Bin", "Expected", "Counted", "Difference", ...(withMoney ? ["Value of difference (Rs)"] : [])]];
  for (const l of d.lines) rows.push([l.sku, l.name, l.rack ?? "", l.bin ?? "", l.expected ?? "", l.counted ?? "", l.variance ?? "", ...(withMoney ? [l.valueDelta ?? ""] : [])]);
  return { filename: `${d.id}.csv`, csv: rows.map((r) => r.map((c) => csvCell(c)).join(",")).join("\r\n") + "\r\n" };
}
