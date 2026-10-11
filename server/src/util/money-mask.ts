import type { Role } from "../types/auth.types.js";

const MONEY_KEYS = new Set([
  "price", "priceAt", "priceSource", "cost", "avgCost", "lastCost", "unitCost", "rate",
  "amount", "subtotal", "taxable", "gst", "totalBeforeTax",
  "stockValue", "deadStockValue", "valueByCategory", "annualValue", "valueDelta", "finalValue",
  "spend", "spendThisYear", "revenue", "profit",
  "consumption", "byCategory",
]);

type Plain = Record<string, unknown>;

const isPlain = (v: unknown): v is Plain => {
  if (typeof v !== "object" || v === null) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

// ponytail: gstRate is a percentage and stays; `value` is money everywhere except a stock-count scope.
const isMoneyKey = (key: string, parent: Plain, parentKey: string | null): boolean => {
  if (MONEY_KEYS.has(key)) return true;
  if (key === "value") return parentKey !== "scope";
  if (key === "total") return !Array.isArray(parent.items);
  return false;
};

const isTable = (v: Plain): boolean => Array.isArray(v.columns) && Array.isArray(v.facts) && Array.isArray(v.rows);

function maskTable(t: Plain): Plain {
  const cols = t.columns as { key: string; type: string }[];
  const drop = new Set(cols.filter((c) => c.type === "money").map((c) => c.key));
  const without = (row: unknown): unknown =>
    isPlain(row) ? Object.fromEntries(Object.entries(row).filter(([k]) => !drop.has(k))) : row;
  const chart = t.chart as { unit?: string } | undefined;
  const out: Plain = {
    ...t,
    columns: cols.filter((c) => !drop.has(c.key)),
    rows: (t.rows as unknown[]).map(without),
    facts: (t.facts as { type: string }[]).filter((f) => f.type !== "money"),
  };
  if (t.totals) out.totals = without(t.totals);
  if (chart?.unit === "money") delete out.chart;
  return out;
}

function walk(node: unknown, parentKey: string | null): unknown {
  if (Array.isArray(node)) {
    return node
      .filter((x) => !(isPlain(x) && x.kind === "rate-vs-cost"))
      .map((x) => walk(x, parentKey));
  }
  if (!isPlain(node)) return node;
  if (isTable(node)) return maskTable(node);
  const out: Plain = {};
  for (const [k, v] of Object.entries(node)) {
    if (isMoneyKey(k, node, parentKey)) continue;
    const next = walk(v, k);
    const emptied = k === "totals" && isPlain(v) && Object.keys(v).length > 0 && isPlain(next) && Object.keys(next).length === 0;
    if (!emptied) out[k] = next;
  }
  return out;
}

export const seesMoney = (role: Role | undefined): boolean => role === undefined || role === "admin" || role === "supplier";

export function stripMoney<T>(data: T): T {
  return walk(data, null) as T;
}

export function maskFor<T>(role: Role | undefined, data: T): T {
  return seesMoney(role) ? data : stripMoney(data);
}
