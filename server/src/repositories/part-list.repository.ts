import { Types, type PipelineStage } from "mongoose";

import { Part } from "../models/Part.js";
import { withLedgerSum, withReorderLevel } from "./stock-move.repository.js";
import type { PartCounts, PartFilter, PartSort } from "../types/part.types.js";
import { escapeRegex } from "../util/regex.util.js";

export interface PartListQuery {
  q?: string;
  ids?: string[];
  category?: string;
  department?: string;
  vendor?: string;
  filter: PartFilter;
  sort: PartSort;
  dir: "asc" | "desc";
  page: number;
  limit: number;
}

export type PartListRow = Record<string, unknown> & { _id: string; onHand: number };

const unprinted = { $eq: [{ $ifNull: ["$printed_at", null] }, null] };

// 0 = out, 1 = low, 2 = in stock: the same rule as the badge on screen.
const LEVEL = {
  $cond: [
    { $lte: ["$onHand", 0] },
    0,
    { $cond: [{ $lte: ["$onHand", "$reorderAt"] }, 1, 2] },
  ],
};

function matchStage(q: PartListQuery): Record<string, unknown> {
  const match: Record<string, unknown> = {};
  if (q.q !== undefined) {
    const re = { $regex: escapeRegex(q.q), $options: "i" };
    match.$or = [{ _id: re }, { name: re }, { part_no: re }];
  }
  if (q.category !== undefined) match.category = q.category;
  if (q.department !== undefined) match.department = q.department;
  if (q.ids !== undefined) match._id = { $in: q.ids };
  if (q.vendor !== undefined) {
    const id = new Types.ObjectId(q.vendor);
    match.$and = [{ $or: [{ supplier_ids: id }, { supplier_id: id }] }];
  }
  return match;
}

const FILTERS: Record<PartFilter, Record<string, unknown>> = {
  all: {},
  unprinted: { printed_at: null },
  low: { level: 1 },
  out: { level: 0 },
};

function sortStage(
  sort: PartSort,
  dir: "asc" | "desc",
): Record<string, 1 | -1> {
  const d = dir === "asc" ? 1 : -1;
  const keys: Record<PartSort, Record<string, 1 | -1>> = {
    name: { name: d },
    code: { _id: d },
    category: { category: d, name: 1 },
    onHand: { onHand: d, name: 1 },
    stock: { level: d, onHand: d, name: 1 },
    label: { printed_at: d, name: 1 },
  };
  const chosen = keys[sort];
  // Mongo sorts by the first key first, so the tie-break goes last.
  return "_id" in chosen ? chosen : { ...chosen, _id: 1 };
}

const count = (cond: unknown): { $sum: unknown } => ({
  $sum: { $cond: [cond, 1, 0] },
});

function pipeline(q: PartListQuery): PipelineStage[] {
  const skip = (q.page - 1) * q.limit;
  return [
    { $match: matchStage(q) },
    { $project: { name: 1, category: 1, printed_at: 1, min_stock: 1 } },
    ...withLedgerSum(["name", "category", "printed_at", "min_stock"], "onHand"),
    ...withReorderLevel("min_stock"),
    { $addFields: { reorderAt: "$min_stock" } },
    { $addFields: { level: LEVEL } },
    { $project: { reorderAt: 0 } },
    {
      $facet: {
        counts: [
          {
            $group: {
              _id: null,
              all: { $sum: 1 },
              unprinted: count(unprinted),
              low: count({ $eq: ["$level", 1] }),
              out: count({ $eq: ["$level", 0] }),
            },
          },
        ],
        total: [{ $match: FILTERS[q.filter] }, { $count: "n" }],
        rows: [
          { $match: FILTERS[q.filter] },
          { $sort: sortStage(q.sort, q.dir) },
          { $skip: skip },
          { $limit: q.limit },
          { $lookup: { from: "parts", localField: "_id", foreignField: "_id", as: "doc" } },
          { $replaceRoot: { newRoot: { $mergeObjects: [{ $first: "$doc" }, { onHand: "$onHand", level: "$level" }] } } },
        ],
      },
    },
  ];
}

interface Facet {
  counts: (PartCounts & { _id: null })[];
  total: { n: number }[];
  rows: PartListRow[];
}

const NONE: PartCounts = { all: 0, unprinted: 0, low: 0, out: 0 };

export async function listPartRows(
  q: PartListQuery,
): Promise<{ rows: PartListRow[]; total: number; counts: PartCounts }> {
  const [facet] = await Part.aggregate<Facet>(pipeline(q)).collation({
    locale: "en",
    strength: 2,
  });
  const { all, unprinted, low, out } = facet.counts[0] ?? NONE;
  const counts = { all, unprinted, low, out };
  return { rows: facet.rows, total: facet.total[0]?.n ?? 0, counts };
}

export async function listCategories(): Promise<string[]> {
  const all = await Part.distinct("category");
  return (all as unknown as (string | null)[])
    .filter((c): c is string => typeof c === "string" && c !== "")
    .sort((a, b) => a.localeCompare(b));
}
