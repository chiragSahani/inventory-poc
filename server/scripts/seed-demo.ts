import bcrypt from "bcryptjs";
import { Types } from "mongoose";

import { connect, disconnect } from "../src/lib/db.js";
import { logger } from "../src/lib/logger.js";
import { AppUser } from "../src/models/AppUser.js";
import { Counter } from "../src/models/Counter.js";
import { InvoiceDraft } from "../src/models/InvoiceDraft.js";
import { IssueRequest } from "../src/models/IssueRequest.js";
import { Part } from "../src/models/Part.js";
import { PartInsight } from "../src/models/PartInsight.js";
import { PurchaseOrder } from "../src/models/PurchaseOrder.js";
import { ReorderRequest } from "../src/models/ReorderRequest.js";
import { Setting } from "../src/models/Setting.js";
import { StockMove } from "../src/models/StockMove.js";
import { Supplier } from "../src/models/Supplier.js";

const DAY = 86_400_000;
const ago = (days: number, hours = 0): Date => new Date(Date.now() - days * DAY - hours * 3_600_000);

// [code, name, part no, category, rack, min stock, on hand]
const PARTS: [string, string, string, string, string, number, number][] = [
  ["SP-0001", "Brake pad set, front", "BP-F-220", "Brakes", "R2-B4", 6, 0],
  ["SP-0002", "Brake pad set, rear", "BP-R-221", "Brakes", "R2-B5", 6, 3],
  ["SP-0003", "Oil filter", "OF-1130", "Filters", "R1-A2", 10, 4],
  ["SP-0004", "Air filter", "AF-2040", "Filters", "R1-A3", 8, 22],
  ["SP-0005", "Fan belt", "FB-8PK", "Belts", "R3-C1", 5, 0],
  ["SP-0006", "Clutch plate", "CP-9920", "Transmission", "R4-D2", 4, 2],
  ["SP-0007", "Ball bearing 6205", "BRG-6205", "Bearings", "R2-B1", 20, 64],
  ["SP-0008", "Hydraulic hose 1/2 in", "HH-12", "Hydraulics", "R5-E3", 12, 9],
  ["SP-0009", "Spark plug", "SPK-NGK7", "Ignition", "R1-A6", 24, 80],
  ["SP-0010", "Coolant 5 L", "CL-5L", "Fluids", "R6-F1", 10, 7],
  ["SP-0011", "Gasket kit", "GK-440", "Engine", "R3-C4", 6, 15],
  ["SP-0012", "Wiper blade", "WB-24", "Body", "R6-F5", 10, 31],
  ["SP-0013", "Fuel pump", "FP-3300", "Fuel", "R4-D6", 3, 5],
  ["SP-0014", "Radiator cap", "RC-16", "Cooling", "R3-C7", 8, 6],
];

async function seedUsers(): Promise<Record<string, string>> {
  const hash = await bcrypt.hash("Demo@1234", 10);
  const rows = [
    { name: "Meena Iyer", role: "manager", email: "meena@accretion.in", wa: "919800100001", last: ago(0, 1) },
    { name: "Sam D'Souza", role: "store", email: "sam@accretion.in", wa: "919800100002", last: ago(0, 3) },
    { name: "Kavita Rao", role: "store", email: "kavita@accretion.in", wa: "919800100003", last: ago(2) },
    { name: "Naveen Pillai", role: "manager", email: "naveen@accretion.in", wa: "919800100004", last: ago(6) },
    { name: "Rahul Verma", role: "mechanic", email: "rahul@accretion.in", wa: "919800100005", last: ago(0, 2) },
    { name: "Imran Sheikh", role: "mechanic", email: "imran@accretion.in", wa: "919800100006", last: ago(1) },
  ];
  const ids: Record<string, string> = {};
  for (const r of rows) {
    const doc = await AppUser.findOneAndUpdate(
      { email: r.email },
      { $setOnInsert: { name: r.name, role: r.role, email: r.email, wa_phone: r.wa, password_hash: hash, active: true, last_active_at: r.last } },
      { upsert: true, new: true },
    );
    ids[r.name] = String(doc._id);
  }
  await AppUser.updateOne(
    { email: "priya@accretion.in" },
    { $setOnInsert: { name: "Priya Shah", role: "store", email: "priya@accretion.in", active: true, invite_hash: "demo-not-a-real-token", invite_expires_at: new Date(Date.now() + 5 * DAY) } },
    { upsert: true },
  );
  await AppUser.updateOne(
    { email: "sunil@accretion.in" },
    { $setOnInsert: { name: "Sunil Kumar", role: "store", email: "sunil@accretion.in", wa_phone: "919800100007", password_hash: hash, active: false, last_active_at: ago(40) } },
    { upsert: true },
  );
  return ids;
}

// A year of believable use per part: [units a day, how lumpy (0 = every day), unit cost in rupees, days since last issue].
const PROFILE: Record<string, [number, number, number, number]> = {
  "SP-0001": [1.2, 0, 640, 3],
  "SP-0002": [0.9, 0, 590, 2],
  "SP-0003": [2.4, 0, 118, 1],
  "SP-0004": [1.1, 0, 175, 1],
  "SP-0005": [0.5, 0.6, 410, 12],
  "SP-0006": [0.2, 0.8, 2150, 18],
  "SP-0007": [1.6, 0.2, 95, 2],
  "SP-0008": [0.7, 0.4, 345, 4],
  "SP-0009": [3.0, 0, 92, 1],
  "SP-0010": [0.8, 0.3, 360, 5],
  "SP-0011": [0.15, 0.9, 780, 70],
  "SP-0012": [0, 0, 130, 999],
  "SP-0013": [0.1, 0.9, 3200, 40],
  "SP-0014": [0.25, 0.7, 96, 25],
};

let seed = 7;
const rand = (): number => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

// Stock moves ending exactly at `target` on hand: an opening balance, one priced receipt 45 days ago, and the
// issues in between.
function history(code: string, target: number, by: string): object[] {
  const [rate, lumpy, cost, since] = PROFILE[code] ?? [0, 0, 100, 999];
  const issues: { qty: number; day: number }[] = [];
  for (let day = 90; day >= since; day--) {
    if (rate === 0 || since === 999) break;
    if (lumpy > 0 && rand() < lumpy) continue;
    const qty = Math.max(1, Math.round((rate / (1 - lumpy)) * (0.5 + rand())));
    issues.push({ qty, day });
  }
  const used = issues.reduce((t, i) => t + i.qty, 0);
  const receive = Math.max(10, Math.round(rate * 30));
  const opening = Math.max(1, target + used - receive);
  const rows: object[] = [
    { sku: code, qty: opening, type: "opening", ref: "Opening stock", unit_cost: Types.Decimal128.fromString(cost.toFixed(2)), by_user: by, created_at: ago(since === 999 ? 300 : 120) },
    { sku: code, qty: receive, type: "receive", ref: "Invoice BI-24-0877", unit_cost: Types.Decimal128.fromString((cost * 1.06).toFixed(2)), by_user: by, created_at: ago(45) },
  ];
  for (const i of issues) rows.push({ sku: code, qty: -i.qty, type: "issue", ref: "Workshop use", by_user: by, created_at: ago(i.day) });
  return rows;
}

async function seedPurchaseHistory(supplierId: string, by: string): Promise<void> {
  if (await PurchaseOrder.exists({})) return;
  const line = (sku: string, qty: number): { sku: string; qty: number } => ({ sku, qty });
  await PurchaseOrder.create([
    { _id: "PO-0001", supplier_id: supplierId, stage: "received", lines: [line("SP-0001", 24), line("SP-0003", 40)], created_by: by, ordered_at: ago(51), received_at: ago(45) },
    { _id: "PO-0002", supplier_id: supplierId, stage: "received", lines: [line("SP-0005", 10)], created_by: by, ordered_at: ago(30), received_at: ago(21) },
    { _id: "PO-0003", supplier_id: supplierId, stage: "ordered", lines: [line("SP-0006", 6), line("SP-0013", 4)], created_by: by, ordered_at: ago(3) },
  ]);
}

async function seedParts(by: string): Promise<void> {
  const bosch = await Supplier.findOneAndUpdate({ name: "Bosch India" }, { $setOnInsert: { name: "Bosch India", gstin: "29AABCB1234F1Z5", lead_days: 5 } }, { upsert: true, new: true });
  await Supplier.updateOne({ name: "Lumax Auto" }, { $setOnInsert: { name: "Lumax Auto", gstin: "27AABCL5678K1Z2", lead_days: 7 } }, { upsert: true });
  await Supplier.updateOne({ name: "Minda Spares" }, { $setOnInsert: { name: "Minda Spares", gstin: "06AABCM9012P1Z8", lead_days: 4 } }, { upsert: true });
  for (const [code, name, partNo, category, rack, min, onHand] of PARTS) {
    await Part.updateOne(
      { _id: code },
      { $setOnInsert: { name, part_no: partNo, category, rack, min_stock: min, criticality: min >= 8 ? "Essential" : "Desirable", supplier_id: bosch._id, lead_days: 5, printed_at: Number(code.slice(3)) % 3 === 0 ? null : ago(20) } },
      { upsert: true },
    );
    const moves = await StockMove.find({ sku: code }).lean();
    const untouched = moves.length === 0 || (moves.length === 2 && moves.every((m) => m.ref === "Opening stock" || m.ref === "Workshop use"));
    if (!untouched) continue;
    await StockMove.deleteMany({ sku: code });
    await StockMove.collection.insertMany(history(code, onHand, by));
  }
  await seedPurchaseHistory(String(bosch._id), by);
  await Part.updateOne({ _id: "SP-0001" }, { $set: { printed_at: null } });
}

async function seedRequests(ids: Record<string, string>): Promise<void> {
  if (await IssueRequest.exists({})) return;
  const rahul = ids["Rahul Verma"] ?? "";
  const imran = ids["Imran Sheikh"] ?? "";
  const mk = (n: number, sku: string, qty: number, who: string, name: string, status: string, age: Date, extra: object = {}): object => ({
    _id: `R-${String(n).padStart(4, "0")}`, sku, qty, requested_by: who, requested_by_name: name, machine: "Press 4", reason: "Scheduled service", via: "app", status, created_at: age, ...extra,
  });
  const vote = (role: string, ok: boolean, at: Date): object => ({ role, ok, via: "app", decided_at: at });
  await IssueRequest.create([
    mk(1, "SP-0003", 2, rahul, "Rahul Verma", "pending", ago(0, 1)),
    mk(2, "SP-0002", 4, imran, "Imran Sheikh", "pending", ago(0, 5), { unusual: true, approvals: [vote("manager", true, ago(0, 4))] }),
    mk(3, "SP-0006", 1, rahul, "Rahul Verma", "pending", ago(1)),
    mk(4, "SP-0007", 6, imran, "Imran Sheikh", "approved", ago(2), { approvals: [vote("manager", true, ago(2)), vote("admin", true, ago(2))] }),
    mk(5, "SP-0010", 2, rahul, "Rahul Verma", "approved", ago(3), { approvals: [vote("manager", true, ago(3)), vote("admin", true, ago(3))] }),
    mk(6, "SP-0014", 3, imran, "Imran Sheikh", "rejected", ago(4), { approvals: [{ ...vote("manager", false, ago(4)), reason: "Check the old one first" }] }),
  ]);
  await Counter.updateOne({ _id: "issue_seq" }, { $set: { seq: 6 } }, { upsert: true });
}

async function seedOrders(by: string): Promise<void> {
  if (await ReorderRequest.exists({})) return;
  await ReorderRequest.create([
    { sku: "SP-0006", qty: 6, status: "ordered", requested_by: by, created_at: ago(5), updated_at: ago(3) },
    { sku: "SP-0013", qty: 4, status: "ordered", requested_by: by, created_at: ago(4), updated_at: ago(1) },
    { sku: "SP-0010", qty: 10, status: "open", requested_by: by, note: "Customer waiting" },
  ]);
}

async function seedInvoices(): Promise<void> {
  if (await InvoiceDraft.exists({})) return;
  const inv = (supplier: string, no: string, kind: string, status: string, age: Date, lines: [string, string | null, number, number][], extra: object = {}): object => ({
    supplier_name: supplier, supplier_name_lc: supplier.toLowerCase(), invoice_no: no, kind, status, received_from: "mailbox", created_at: age,
    invoice_date: age,
    lines: lines.map(([description, sku, qty, rate]) => ({ description, sku, qty, rate: rate.toFixed(2) })),
    total_before_tax: lines.reduce((s, [, , q, r]) => s + q * r, 0).toFixed(2), ...extra,
  });
  await InvoiceDraft.create([
    inv("Bosch India", "BI-24-0912", "tax", "staged", ago(0, 3), [["Brake pad set, front", null, 12, 640], ["Brake pad set, rear", null, 12, 590], ["Oil filter", null, 40, 118]]),
    inv("Lumax Auto", "PF-1187", "proforma", "staged", ago(1), [["Clutch plate", null, 6, 2150], ["Fan belt 8PK", null, 10, 410]]),
    inv("Minda Spares", "MS/24/0455", "tax", "staged", ago(2), [["Hydraulic hose 1/2 in", null, 20, 345], ["Gasket kit", null, 10, 780]]),
    inv("Bosch India", "BI-24-0877", "tax", "posted", ago(8), [["Air filter", "SP-0004", 30, 175], ["Spark plug", "SP-0009", 100, 92]], { posted_at: ago(8) }),
    inv("Lumax Auto", "PF-1102", "proforma", "staged", ago(12), [["Radiator cap", "SP-0014", 20, 96]], { replaced_by: "tax-demo" }),
  ]);
  await Setting.updateOne({ _id: "mailbox" }, { $set: { value: { connected: true, last_checked_at: ago(0, 0.1) } } }, { upsert: true });
}

async function main(): Promise<void> {
  await connect();
  const ids = await seedUsers();
  const owner = (await AppUser.findOne({ role: "admin" }))?._id.toString() ?? "";
  await seedParts(owner);
  await PartInsight.deleteMany({});
  await seedRequests(ids);
  await seedOrders(owner);
  await seedInvoices();
  logger.info("Demo data is in. Demo users sign in with their email and the password Demo@1234.");
  await disconnect();
}

main().catch((err: unknown) => {
  logger.error({ err }, "Failed to seed demo data");
  process.exit(1);
});
