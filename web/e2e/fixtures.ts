const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();
const REASON = "Using about 2.4 a day over the last 90 days; the supplier usually delivers in 6 days.";

// What GET /api/insights/dashboard answers for a store with a month of use.
export const dashboardFixture = {
  period: { key: "month", label: "This month", previousLabel: "last month", from: ago(4 * 86_400_000), to: ago(0) },
  kpis: {
    stockValue: { value: 1740000, deltaPct: 12, spark: [11, 12, 12, 13, 14, 15, 16, 17].map((n) => n * 100000) },
    toReorder: { count: 7, out: 2, low: 5 },
    requests: { waiting: 2, oldestAt: ago(3 * 3_600_000) },
    consumption: {
      value: 124800,
      previous: 100000,
      deltaPct: 24.8,
      bars: [{ label: "1 Oct", value: 22000 }, { label: "8 Oct", value: 31000 }, { label: "15 Oct", value: 28000 }, { label: "22 Oct", value: 43800 }],
    },
  },
  byCategory: [
    { category: "Brakes", current: 82000, previous: 60000 },
    { category: "Filters", current: 42800, previous: 40000 },
    { category: "Belts", current: 31000, previous: 38000 },
    { category: "Bearings", current: 24000, previous: 12000 },
    { category: "Hydraulics", current: 18000, previous: 19000 },
  ],
  health: { inStock: { parts: 6, value: 1240000 }, low: { parts: 5, value: 310000 }, out: { parts: 2, value: 0 }, notMoving: { parts: 1, value: 190000 } },
  runsOutSoonest: [
    { sku: "SP-0003", name: "Oil filter", onHand: 4, daysOfCover: 1.7, avgDailyUsage: 2.4, leadTimeDays: 6, suggestedOrderQty: 34, reason: REASON },
    { sku: "SP-0002", name: "Brake pad set, rear", onHand: 3, daysOfCover: 3.2, avgDailyUsage: 0.95, leadTimeDays: 5, suggestedOrderQty: 9, reason: REASON },
    { sku: "SP-0010", name: "Coolant 5 L", onHand: 7, daysOfCover: 10.8, avgDailyUsage: 0.65, leadTimeDays: 5, suggestedOrderQty: 7, reason: REASON },
  ],
  mostUsed: [
    { rank: 1, sku: "SP-0003", name: "Oil filter", category: "Filters", units: 62, value: 7316, trend: [3, 4, 2, 5, 6, 4, 7, 8], onHand: 4, daysOfCover: 1.7, reason: REASON },
    { rank: 2, sku: "SP-0001", name: "Brake pad set, front", category: "Brakes", units: 41, value: 26240, trend: [5, 4, 6, 3, 5, 6, 4, 5], onHand: 0, daysOfCover: 0, reason: REASON },
    { rank: 3, sku: "SP-0009", name: "Spark plug", onHand: 80, category: "Ignition", units: 90, value: 8280, trend: [10, 12, 11, 13, 12, 14, 11, 15], daysOfCover: 29, reason: REASON },
  ],
  filters: { categories: ["Brakes", "Filters"], mechanics: ["Rahul Verma"], machines: ["Press 4"] },
  computedAt: ago(5 * 3_600_000),
};

export const partFixture = { sku: "SP-0003", name: "Oil filter", partNo: "OF-1130", category: "Filters", rack: "R1-A2", minStock: 10, leadDays: 5, price: 118, printedAt: ago(20 * 86_400_000), onHand: 4 };

export const insightFixture = {
  sku: "SP-0003", avgDailyUsage: 2.4, usagePattern: "steady", confidence: "High", leadTimeDays: 6, leadTimeSource: "learned", safetyStock: 4,
  reorderPoint: { manual: 10, suggested: 19, effective: 10 }, suggestedOrderQty: 34, daysOfCover: 1.7, onHand: 4, onOrder: 12, reserved: 2, available: 2,
  abc: "A", movementClass: "fast", avgCost: 118, stockValue: 472, computedAt: ago(5 * 3_600_000),
  reasons: { cover: REASON, reorderPoint: "2.4 a day for 6 days of delivery, plus 4 spare for busy days." },
};

export const historyFixture = {
  levels: Array.from({ length: 90 }, (_, i) => ({ date: new Date(Date.now() - (89 - i) * 86_400_000).toISOString().slice(0, 10), onHand: Math.max(2, 44 - Math.floor(i / 2.2) + (i % 14 === 13 ? 24 : 0)) })),
  usageByMechanic: [{ name: "Rahul Verma", units: 30 }, { name: "Imran Sheikh", units: 12 }, { name: "Not recorded", units: 8 }],
};

export const movesFixture = [
  { id: "m3", type: "issue", qty: -5, before: 9, after: 4, ref: "R-0007 · Press 4", byName: "Sam D'Souza", createdAt: ago(2 * 3_600_000) },
  { id: "m2", type: "receive", qty: 10, before: -1, after: 9, ref: "Invoice BI-24-0877", byName: "Asha Rao", createdAt: ago(86_400_000) },
  { id: "m1", type: "opening", qty: 60, before: 0, after: 60, ref: "Opening stock", createdAt: ago(40 * 86_400_000) },
];

export const purchasesFixture = [
  { id: "PO-0001", stage: "received", supplier: "Bosch India", qty: 40, orderedAt: ago(51 * 86_400_000), receivedAt: ago(45 * 86_400_000), leadDays: 6 },
  { id: "PO-0004", stage: "ordered", supplier: "Bosch India", qty: 12, orderedAt: ago(3 * 86_400_000), receivedAt: null, leadDays: null },
];
