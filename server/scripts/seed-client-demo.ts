import bcrypt from "bcryptjs";
import { Types } from "mongoose";

import { connect, disconnect } from "../src/lib/db.js";
import { logger } from "../src/lib/logger.js";
import { formatPoId } from "../src/mappers/purchase-order.mapper.js";
import { AppUser } from "../src/models/AppUser.js";
import { Customer } from "../src/models/Customer.js";
import { InvoiceDraft } from "../src/models/InvoiceDraft.js";
import { IssueRequest } from "../src/models/IssueRequest.js";
import { Part } from "../src/models/Part.js";
import { PurchaseOrder } from "../src/models/PurchaseOrder.js";
import { ReorderRequest } from "../src/models/ReorderRequest.js";
import { StockCount } from "../src/models/StockCount.js";
import { StockMove } from "../src/models/StockMove.js";
import { Supplier } from "../src/models/Supplier.js";
import {
  raiseCounter,
  readCounter,
} from "../src/repositories/counter.repository.js";
import { recomputeAll } from "../src/services/insight.service.js";
import { formatRequestId } from "../src/services/issue-request.service.js";

// A full client demo: 90 days of use on 24 parts, the orders that fed them, and today's open work.
// Part names and numbers stay clear of design/stock-value-test.xlsx so that file can be imported live.
// Rerunning is a no-op once SP-0001 exists.

const DAY = 86_400_000;
const midnight = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
const at = (daysAgo: number, hour = 10): Date =>
  new Date(midnight - daysAgo * DAY + hour * 3_600_000);
const ago = (days: number, hours = 0): Date =>
  new Date(Date.now() - days * DAY - hours * 3_600_000);
const d128 = (n: number): Types.Decimal128 =>
  Types.Decimal128.fromString(n.toFixed(2));

let seed = 11;
const rand = (): number => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T>(xs: T[]): T => xs[Math.floor(rand() * xs.length)] as T;

type Trend = "steady" | "rising" | "slowing";
type SupplierKey = "bosch" | "skf" | "parker" | "schneider" | "gates";

const SUPPLIERS: Record<
  SupplierKey | "ganesh",
  {
    name: string;
    gstin: string;
    lead: number;
    contact: string;
    wa: string;
    email: string;
    terms: string;
  }
> = {
  bosch: {
    name: "Bosch India",
    gstin: "29AABCB1234F1Z5",
    lead: 5,
    contact: "Prakash Rao",
    wa: "919845000101",
    email: "orders@bosch.example.com",
    terms: "30 days",
  },
  skf: {
    name: "SKF India",
    gstin: "27AAACS1234A1Z9",
    lead: 7,
    contact: "Ravi Menon",
    wa: "919845000102",
    email: "sales@skf.example.com",
    terms: "45 days",
  },
  parker: {
    name: "Parker Hannifin India",
    gstin: "29AAACP5678B1Z3",
    lead: 10,
    contact: "Deepa Nair",
    wa: "919845000103",
    email: "orders@parker.example.com",
    terms: "30 days",
  },
  schneider: {
    name: "Schneider Electric India",
    gstin: "07AAACS9012C1Z1",
    lead: 6,
    contact: "Arjun Mehta",
    wa: "919845000104",
    email: "trade@schneider.example.com",
    terms: "Advance",
  },
  gates: {
    name: "Gates Unitta India",
    gstin: "33AAACG3456D1Z7",
    lead: 8,
    contact: "Vikram Iyer",
    wa: "919845000105",
    email: "sales@gates.example.com",
    terms: "30 days",
  },
  ganesh: {
    name: "Shree Ganesh Traders",
    gstin: "24AAKFS7788E1Z4",
    lead: 3,
    contact: "Mahesh Patel",
    wa: "919845000106",
    email: "ganesh.traders@example.com",
    terms: "Cash",
  },
};

const CUSTOMERS = [
  "Raju Mechanic",
  "Suresh Fitter",
  "Anil Electrician",
  "Maintenance Team A",
  "Plant 2 Workshop",
];
const REGULAR: Record<string, string> = {
  "Forklift 3": "Raju Mechanic",
  "Press 4": "Maintenance Team A",
  "CNC Lathe 2": "Suresh Fitter",
  "Air compressor 1": "Anil Electrician",
  "Conveyor A": "Plant 2 Workshop",
  "Injection moulding 1": "Maintenance Team A",
};

interface PartSpec {
  name: string;
  partNo: string;
  category: string;
  rack: string;
  min: number | null;
  onHand: number;
  rate: number;
  lumpy: number;
  cost: number;
  lastIssue: number;
  trend: Trend;
  supplier: SupplierKey;
  machine: string;
  unit: "pcs" | "set" | "litre" | "metre";
  gst: 18 | 28;
  hsn: string;
  criticality: "Vital" | "Essential" | "Desirable";
  pack?: number;
  brand: string;
}

const p = (
  name: string,
  partNo: string,
  category: string,
  rack: string,
  min: number | null,
  onHand: number,
  rate: number,
  lumpy: number,
  cost: number,
  lastIssue: number,
  trend: Trend,
  supplier: SupplierKey,
  machine: string,
  unit: PartSpec["unit"],
  gst: 18 | 28,
  hsn: string,
  criticality: PartSpec["criticality"],
  brand: string,
  pack?: number,
): PartSpec => ({
  name,
  partNo,
  category,
  rack,
  min,
  onHand,
  rate,
  lumpy,
  cost,
  lastIssue,
  trend,
  supplier,
  machine,
  unit,
  gst,
  hsn,
  criticality,
  brand,
  pack,
});

// lastIssue 999 = never issued: dead stock.
const PARTS: PartSpec[] = [
  p(
    "Brake pad set, front",
    "BP-F-220",
    "Brakes",
    "R2-B4",
    6,
    0,
    1.0,
    0,
    640,
    2,
    "steady",
    "bosch",
    "Forklift 3",
    "set",
    28,
    "8708",
    "Vital",
    "Bosch",
  ),
  p(
    "Brake pad set, rear",
    "BP-R-221",
    "Brakes",
    "R2-B5",
    6,
    3,
    0.8,
    0,
    590,
    1,
    "steady",
    "bosch",
    "Forklift 3",
    "set",
    28,
    "8708",
    "Essential",
    "Bosch",
  ),
  p(
    "Fuel filter",
    "FF-1130",
    "Filters",
    "R1-A2",
    10,
    4,
    1.4,
    0,
    118,
    1,
    "rising",
    "bosch",
    "Forklift 3",
    "pcs",
    18,
    "8421",
    "Essential",
    "Bosch",
  ),
  p(
    "Air filter, compressor",
    "AFC-2040",
    "Filters",
    "R1-A3",
    8,
    22,
    1.0,
    0.1,
    175,
    1,
    "steady",
    "bosch",
    "Air compressor 1",
    "pcs",
    18,
    "8421",
    "Desirable",
    "Bosch",
  ),
  p(
    "Hydraulic return filter",
    "HRF-310",
    "Filters",
    "R1-A4",
    4,
    9,
    0.3,
    0.5,
    1450,
    6,
    "steady",
    "parker",
    "Press 4",
    "pcs",
    18,
    "8421",
    "Essential",
    "Parker",
  ),
  p(
    "Fan belt 8PK",
    "FB-8PK",
    "Belts",
    "R3-C1",
    5,
    0,
    0.5,
    0.6,
    410,
    9,
    "steady",
    "gates",
    "Air compressor 1",
    "pcs",
    18,
    "4010",
    "Essential",
    "Gates",
  ),
  p(
    "Conveyor belt joint kit",
    "CBJ-500",
    "Belts",
    "R3-C2",
    2,
    5,
    0.1,
    0.85,
    2800,
    20,
    "steady",
    "gates",
    "Conveyor A",
    "set",
    18,
    "4010",
    "Desirable",
    "Gates",
  ),
  p(
    "Ball bearing 6305",
    "BRG-6305",
    "Bearings",
    "R2-B1",
    20,
    64,
    1.6,
    0.2,
    95,
    2,
    "steady",
    "skf",
    "Conveyor A",
    "pcs",
    18,
    "8482",
    "Vital",
    "SKF",
    10,
  ),
  p(
    "Taper roller bearing 32208",
    "TRB-32208",
    "Bearings",
    "R2-B2",
    6,
    14,
    0.5,
    0.3,
    860,
    3,
    "slowing",
    "skf",
    "CNC Lathe 2",
    "pcs",
    18,
    "8482",
    "Essential",
    "SKF",
  ),
  p(
    "Hydraulic hose 3/4 in",
    "HH-34",
    "Hydraulics",
    "R5-E3",
    12,
    9,
    0.7,
    0.4,
    345,
    4,
    "rising",
    "parker",
    "Press 4",
    "metre",
    18,
    "4009",
    "Vital",
    "Parker",
  ),
  p(
    "Hydraulic seal kit",
    "HSK-63",
    "Hydraulics",
    "R5-E4",
    4,
    7,
    0.2,
    0.7,
    1250,
    10,
    "steady",
    "parker",
    "Press 4",
    "set",
    18,
    "4016",
    "Essential",
    "Parker",
  ),
  p(
    "Hydraulic oil 68, 20 L",
    "HO-68-20",
    "Lubricants",
    "R6-F1",
    4,
    6,
    0.25,
    0.5,
    3900,
    5,
    "steady",
    "parker",
    "Injection moulding 1",
    "pcs",
    18,
    "2710",
    "Essential",
    "Parker",
  ),
  p(
    "Spark plug",
    "SPK-NGK7",
    "Ignition",
    "R1-A6",
    24,
    80,
    3.0,
    0,
    92,
    1,
    "steady",
    "bosch",
    "Forklift 3",
    "pcs",
    28,
    "8511",
    "Desirable",
    "NGK",
    4,
  ),
  p(
    "Inductive sensor M12",
    "IS-M12",
    "Electrical",
    "R7-G1",
    5,
    8,
    0.2,
    0.7,
    1650,
    8,
    "steady",
    "schneider",
    "Injection moulding 1",
    "pcs",
    18,
    "8536",
    "Vital",
    "Schneider",
  ),
  p(
    "Overload relay 9-13A",
    "OLR-913",
    "Electrical",
    "R7-G2",
    3,
    4,
    0.1,
    0.85,
    2100,
    15,
    "steady",
    "schneider",
    "Air compressor 1",
    "pcs",
    18,
    "8536",
    "Essential",
    "Schneider",
  ),
  p(
    "MCB 16A, 3 pole",
    "MCB-16-3P",
    "Electrical",
    "R7-G3",
    6,
    11,
    0.15,
    0.8,
    980,
    12,
    "steady",
    "schneider",
    "Conveyor A",
    "pcs",
    18,
    "8536",
    "Desirable",
    "Schneider",
  ),
  p(
    "Coolant 5 L",
    "CL-5L",
    "Fluids",
    "R6-F2",
    10,
    7,
    0.8,
    0.3,
    360,
    3,
    "steady",
    "bosch",
    "CNC Lathe 2",
    "pcs",
    18,
    "3820",
    "Essential",
    "Castrol",
  ),
  p(
    "Gasket kit",
    "GK-440",
    "Engine",
    "R3-C4",
    6,
    15,
    0.3,
    0.6,
    780,
    40,
    "slowing",
    "bosch",
    "Forklift 3",
    "set",
    28,
    "8484",
    "Desirable",
    "Victor Reinz",
  ),
  p(
    "Wiper blade",
    "WB-24",
    "Body",
    "R6-F5",
    10,
    31,
    0,
    0,
    130,
    999,
    "steady",
    "bosch",
    "Forklift 3",
    "pcs",
    28,
    "8512",
    "Desirable",
    "Bosch",
  ),
  p(
    "Fuel pump",
    "FP-3300",
    "Fuel",
    "R4-D6",
    3,
    5,
    0.1,
    0.9,
    3200,
    30,
    "steady",
    "bosch",
    "Forklift 3",
    "pcs",
    28,
    "8413",
    "Vital",
    "Bosch",
  ),
  p(
    "Radiator cap",
    "RC-16",
    "Cooling",
    "R3-C7",
    8,
    6,
    0.25,
    0.7,
    96,
    25,
    "steady",
    "bosch",
    "Forklift 3",
    "pcs",
    28,
    "8708",
    "Desirable",
    "Bosch",
  ),
  p(
    "Pneumatic cylinder seal kit",
    "PCS-40",
    "Pneumatics",
    "R5-E6",
    null,
    12,
    0,
    0,
    540,
    999,
    "steady",
    "parker",
    "Press 4",
    "set",
    18,
    "4016",
    "Desirable",
    "Parker",
  ),
  p(
    "Clutch plate",
    "CP-9920",
    "Transmission",
    "R4-D2",
    4,
    2,
    0.2,
    0.8,
    2150,
    18,
    "steady",
    "bosch",
    "Forklift 3",
    "pcs",
    28,
    "8708",
    "Essential",
    "Valeo",
  ),
  p(
    "Chuck jaw set",
    "CJS-200",
    "Machine tools",
    "R8-H1",
    2,
    3,
    0.06,
    0.9,
    5400,
    30,
    "steady",
    "skf",
    "CNC Lathe 2",
    "set",
    18,
    "8466",
    "Essential",
    "Bison",
  ),
];

const code = (i: number): string => `SP-${String(i + 1).padStart(4, "0")}`;
const factor = (trend: Trend, daysAgo: number): number => {
  if (trend === "rising") return daysAgo > 28 ? 0.45 : 1.7;
  if (trend === "slowing") return daysAgo > 28 ? 1.4 : 0.15;
  return 1;
};

interface Ev {
  sku: string;
  qty: number;
  t: Date;
  type: "opening" | "receive" | "issue" | "count";
  ref?: string;
  cost?: number;
  supplierId?: Types.ObjectId;
  customerId?: Types.ObjectId;
  byUser?: string;
  reqId?: string;
}

async function seedPeople(): Promise<{
  owner: string;
  managers: string[];
  store: string[];
}> {
  const owner = await AppUser.findOne({ role: "admin" });
  if (!owner) throw new Error("No owner yet. Run seed:admin first.");
  const hash = await bcrypt.hash("Demo@1234", 10);
  const people: [string, "manager" | "store", string, string, number][] = [
    ["Meena Iyer", "manager", "meena@example.com", "919800200001", 0],
    ["Naveen Pillai", "manager", "naveen@example.com", "919800200002", 3],
    ["Sam D'Souza", "store", "sam@example.com", "919800200003", 0],
    ["Kavita Rao", "store", "kavita@example.com", "919800200004", 1],
  ];
  const ids: Record<string, string> = {};
  for (const [name, role, email, wa, last] of people) {
    const [first_name, last_name] = name.split(" ");
    const u = await AppUser.findOneAndUpdate(
      { email },
      {
        $setOnInsert: {
          name,
          first_name,
          last_name,
          role,
          email,
          wa_phone: wa,
          password_hash: hash,
          active: true,
          last_active_at: ago(last, 2),
        },
      },
      { upsert: true, new: true },
    );
    ids[name] = String(u._id);
  }
  await AppUser.updateOne(
    { email: "priya@example.com" },
    {
      $setOnInsert: {
        name: "Priya Shah",
        role: "store",
        email: "priya@example.com",
        active: true,
        invite_hash: "demo-not-a-real-token",
        invite_expires_at: ago(-5),
      },
    },
    { upsert: true },
  );
  await AppUser.updateOne(
    { email: "sunil@example.com" },
    {
      $setOnInsert: {
        name: "Sunil Kumar",
        role: "store",
        email: "sunil@example.com",
        wa_phone: "919800200007",
        password_hash: hash,
        active: false,
        last_active_at: ago(40),
      },
    },
    { upsert: true },
  );
  return {
    owner: String(owner._id),
    managers: [ids["Meena Iyer"]!, ids["Naveen Pillai"]!],
    store: [ids["Sam D'Souza"]!, ids["Kavita Rao"]!],
  };
}

async function seedSuppliers(): Promise<Record<string, Types.ObjectId>> {
  const out: Record<string, Types.ObjectId> = {};
  for (const [key, s] of Object.entries(SUPPLIERS)) {
    const bad =
      key === "ganesh"
        ? {
            blacklisted: true,
            blacklist_reason: "Sent used bearings twice",
            blacklisted_at: ago(20),
          }
        : {};
    const doc = await Supplier.findOneAndUpdate(
      { name: s.name },
      {
        $setOnInsert: {
          name: s.name,
          gstin: s.gstin,
          lead_days: s.lead,
          contact_name: s.contact,
          wa_phone: s.wa,
          email: s.email,
          payment_terms: s.terms,
          ...bad,
        },
      },
      { upsert: true, new: true },
    );
    out[key] = doc._id;
  }
  return out;
}

async function seedCustomers(): Promise<Record<string, Types.ObjectId>> {
  const out: Record<string, Types.ObjectId> = {};
  for (const [i, name] of CUSTOMERS.entries()) {
    const doc = await Customer.findOneAndUpdate(
      { name, active: true },
      { $setOnInsert: { name, phone: `91990000010${i}` } },
      { upsert: true, new: true },
    );
    out[name] = doc._id;
  }
  return out;
}

function plannedIssues(spec: PartSpec): { daysAgo: number; qty: number }[] {
  const out: { daysAgo: number; qty: number }[] = [];
  if (spec.rate === 0) return out;
  for (let d = 90; d >= spec.lastIssue; d--) {
    if (d !== spec.lastIssue && spec.lumpy > 0 && rand() < spec.lumpy) continue;
    const qty = Math.max(
      1,
      Math.round(
        ((spec.rate * factor(spec.trend, d)) / (1 - spec.lumpy)) *
          (0.5 + rand()),
      ),
    );
    out.push({ daysAgo: d, qty });
  }
  return out;
}

interface PoPlan {
  supplier: SupplierKey;
  lines: { sku: string; qty: number; rate: number; gst: number }[];
  stage: "draft" | "ordered" | "transit" | "received";
  ordered?: Date;
  received?: Date;
  dispatched?: Date;
  expected?: Date;
  created: Date;
  notes?: string;
  partial?: { sku: string; qty: number; t: Date };
}

function historyOrders(): PoPlan[] {
  const out: PoPlan[] = [];
  for (const key of ["bosch", "skf", "parker", "schneider", "gates"] as const) {
    const lead = SUPPLIERS[key].lead;
    for (const [orderedAgo, priceMul] of [
      [84, 0.95],
      [56, 0.98],
      [28, 1],
    ] as const) {
      const lines = PARTS.flatMap((s, i) => {
        if (s.supplier !== key || s.rate === 0) return [];
        // Parts that ran dry are the ones whose last order never came.
        if (orderedAgo === 28 && s.onHand === 0) return [];
        const pack = s.pack ?? 1;
        const qty = Math.max(
          pack,
          Math.ceil(Math.max(2, Math.round(s.rate * 28)) / pack) * pack,
        );
        return [
          {
            sku: code(i),
            qty,
            rate: Math.round(s.cost * priceMul * 100) / 100,
            gst: s.gst,
          },
        ];
      });
      if (lines.length)
        out.push({
          supplier: key,
          lines,
          stage: "received",
          ordered: at(orderedAgo, 11),
          received: at(orderedAgo - lead, 15),
          created: at(orderedAgo, 10),
        });
    }
  }
  return out;
}

const sku = (partNo: string): string =>
  code(PARTS.findIndex((s) => s.partNo === partNo));
const line = (
  partNo: string,
  qty: number,
): { sku: string; qty: number; rate: number; gst: number } => {
  const s = PARTS.find((x) => x.partNo === partNo)!;
  return { sku: sku(partNo), qty, rate: s.cost, gst: s.gst };
};

const openOrders = (): PoPlan[] => [
  {
    supplier: "bosch",
    lines: [line("BP-F-220", 24), line("CP-9920", 6)],
    stage: "ordered",
    created: ago(3, 4),
    ordered: ago(3, 3),
    expected: at(-2),
    notes: "Forklift 3 service due next week",
  },
  {
    supplier: "gates",
    lines: [line("FB-8PK", 20)],
    stage: "transit",
    created: ago(6),
    ordered: ago(6),
    dispatched: ago(1, 5),
    expected: at(-1),
  },
  {
    supplier: "schneider",
    lines: [line("IS-M12", 6), line("MCB-16-3P", 10)],
    stage: "ordered",
    created: ago(9),
    ordered: ago(9),
    expected: at(-3),
    partial: { sku: sku("IS-M12"), qty: 2, t: ago(1, 3) },
  },
  {
    supplier: "parker",
    lines: [line("HH-34", 60), line("HSK-63", 6)],
    stage: "draft",
    created: ago(0, 2),
    notes: "Hose usage is going up on Press 4",
  },
];

async function main(): Promise<void> {
  await connect();
  if (await Part.exists({ _id: "SP-0001" })) {
    logger.info("Client demo data is already in. Nothing to do.");
    await disconnect();
    return;
  }
  const { owner, managers, store } = await seedPeople();
  const suppliers = await seedSuppliers();
  const customers = await seedCustomers();

  // Purchase orders, oldest first, numbered after whatever is already there.
  const plans = [...historyOrders(), ...openOrders()].sort(
    (a, b) => a.created.getTime() - b.created.getTime(),
  );
  let poSeq = await readCounter("po_seq");
  const events: Ev[] = [];
  const poDocs = plans.map((plan) => {
    const id = formatPoId(++poSeq);
    const supplierId = suppliers[plan.supplier]!;
    if (plan.stage === "received")
      for (const l of plan.lines)
        events.push({
          sku: l.sku,
          qty: l.qty,
          t: plan.received!,
          type: "receive",
          ref: id,
          cost: l.rate,
          supplierId,
          byUser: pick(store),
        });
    if (plan.partial)
      events.push({
        sku: plan.partial.sku,
        qty: plan.partial.qty,
        t: plan.partial.t,
        type: "receive",
        ref: id,
        cost: plan.lines.find((l) => l.sku === plan.partial!.sku)!.rate,
        supplierId,
        byUser: store[0],
      });
    return {
      _id: id,
      supplier_id: supplierId,
      stage: plan.stage,
      notes: plan.notes,
      created_by: managers[0],
      created_at: plan.created,
      updated_at: plan.received ?? plan.created,
      lines: plan.lines.map((l) => ({
        sku: l.sku,
        qty: l.qty,
        rate: l.rate,
        gst_rate: l.gst,
      })),
      ...(plan.stage === "draft"
        ? {}
        : {
            approved_by: owner,
            ordered_at: plan.ordered,
            confirmed_at: plan.ordered,
          }),
      ...(plan.dispatched ? { dispatched_at: plan.dispatched } : {}),
      ...(plan.expected ? { expected_on: plan.expected } : {}),
      ...(plan.received
        ? { received_at: plan.received, any_received: true }
        : {}),
      ...(plan.partial ? { any_received: true } : {}),
    };
  });

  // Issues: every one is an approved request, so the dashboard can filter by mechanic and machine.
  const planned = PARTS.flatMap((s, i) =>
    plannedIssues(s).map((x) => ({ i, ...x })),
  );
  planned.sort((a, b) => b.daysAgo - a.daysAgo || a.i - b.i);
  let reqSeq = await readCounter("issue_seq");
  const requests: object[] = [];
  for (const x of planned) {
    const s = PARTS[x.i]!;
    const id = formatRequestId(++reqSeq);
    const machine = rand() < 0.8 ? s.machine : pick(Object.keys(REGULAR));
    const who = rand() < 0.75 ? REGULAR[machine]! : pick(CUSTOMERS);
    const t = at(x.daysAgo, 9 + Math.floor(rand() * 9));
    const by = pick(store);
    const value = Math.round(x.qty * s.cost);
    // The app's default rule: ₹150 or less, never a Vital part.
    const auto = value <= 150 && s.criticality !== "Vital";
    const byOwner = rand() < 0.3;
    events.push({
      sku: code(x.i),
      qty: -x.qty,
      t: new Date(t.getTime() + (auto ? 0 : 40 * 60_000)),
      type: "issue",
      ref: `${id} · ${machine}`,
      customerId: customers[who],
      byUser: by,
      reqId: id,
    });
    requests.push({
      _id: id,
      sku: code(x.i),
      qty: x.qty,
      requested_by: by,
      requested_by_name: who,
      requested_by_role: "store",
      customer_id: customers[who],
      machine,
      channel: rand() < 0.12 ? "whatsapp" : "counter",
      reason: pick([
        "Breakdown",
        "Scheduled service",
        "Preventive maintenance",
        "Replacement",
      ]),
      via: "app",
      status: "approved",
      kind: "issue",
      created_at: t,
      ...(auto
        ? { auto_reason: `Normal quantity, value ${value} under limit 150` }
        : {
            approvals: [
              {
                role: rand() < 0.7 ? "manager" : "admin",
                ok: true,
                via: "app",
                user_id: rand() < 0.7 ? managers[0] : owner,
                decided_at: new Date(t.getTime() + 40 * 60_000),
              },
            ],
          }),
    });
  }

  // One approved count on rack R2 last month, with a bearing short by two.
  const countAt = at(25, 17);
  const r2 = PARTS.flatMap((s, i) =>
    s.rack.startsWith("R2-") ? [code(i)] : [],
  );
  events.push({
    sku: sku("BRG-6305"),
    qty: -2,
    t: countAt,
    type: "count",
    ref: "Stock count CNT-001",
    byUser: store[0],
  });

  // Openings: enough that stock ends at the planned figure and never dips below zero on the way.
  const moves: object[] = [];
  const balanceAt = new Map<string, (t: Date) => number>();
  const finals = new Map<string, number>();
  for (const [i, s] of PARTS.entries()) {
    const c = code(i);
    const own = events
      .filter((e) => e.sku === c)
      .sort((a, b) => a.t.getTime() - b.t.getTime());
    let run = 0;
    let low = 0;
    for (const e of own) {
      run += e.qty;
      low = Math.min(low, run);
    }
    const opening = Math.max(-low, s.onHand - run);
    const openAt = s.rate === 0 ? at(240, 9) : at(120, 9);
    own.unshift({
      sku: c,
      qty: opening,
      t: openAt,
      type: "opening",
      ref: "Opening stock",
      cost: Math.round(s.cost * 0.94 * 100) / 100,
      byUser: owner,
    });
    balanceAt.set(c, (t) =>
      own.reduce((sum, e) => (e.t <= t ? sum + e.qty : sum), 0),
    );
    finals.set(
      c,
      own.reduce((sum, e) => sum + e.qty, 0),
    );
    for (const e of own) {
      moves.push({
        sku: e.sku,
        qty: e.qty,
        type: e.type,
        ref: e.ref,
        by_user: e.byUser,
        created_at: e.t,
        ...(e.cost != null ? { unit_cost: d128(e.cost) } : {}),
        ...(e.supplierId ? { supplier_id: e.supplierId } : {}),
        ...(e.customerId ? { customer_id: e.customerId } : {}),
      });
    }
  }

  await Part.insertMany(
    PARTS.map((s, i) => ({
      _id: code(i),
      name: s.name,
      part_no: s.partNo,
      category: s.category,
      rack: s.rack,
      machine: s.machine,
      brand: s.brand,
      supplier_id: suppliers[s.supplier],
      supplier_ids: [suppliers[s.supplier]],
      lead_days: SUPPLIERS[s.supplier].lead,
      ...(s.min != null ? { min_stock: s.min } : {}),
      criticality: s.criticality,
      unit: s.unit,
      hsn: s.hsn,
      gst_rate: s.gst,
      ...(s.pack ? { pack_size: s.pack, moq: s.pack } : {}),
      price: d128(s.cost),
      price_source: "Invoice",
      price_at: at(42 - SUPPLIERS[s.supplier].lead),
      printed_at: i % 7 === 3 ? null : at(100),
      created_at: at(s.rate === 0 ? 240 : 120),
      updated_at: at(20),
    })),
  );
  await PurchaseOrder.insertMany(poDocs);
  await IssueRequest.insertMany(requests);
  await StockMove.insertMany(moves);

  // Today's open work: what the dashboard and the Requests page ask someone to decide.
  const open: [string, number, string, string, number, object?][] = [
    ["FF-1130", 4, "Suresh Fitter", "Forklift 3", 0.7],
    ["BRG-6305", 12, "Plant 2 Workshop", "Conveyor A", 3, { unusual: true }],
    ["HSK-63", 2, "Maintenance Team A", "Press 4", 26],
    ["CP-9920", 3, "Raju Mechanic", "Forklift 3", 5],
  ];
  const now: object[] = open.map(
    ([partNo, qty, who, machine, hoursAgo, extra]) => ({
      _id: formatRequestId(++reqSeq),
      sku: sku(partNo),
      qty,
      requested_by: store[0],
      requested_by_name: who,
      requested_by_role: "store",
      customer_id: customers[who],
      machine,
      channel: "counter",
      reason: "Breakdown",
      via: "app",
      status: "pending",
      kind: "issue",
      created_at: ago(0, hoursAgo),
      ...extra,
    }),
  );
  const schneiderPo = poDocs.find(
    (d) => d.stage === "ordered" && d.supplier_id.equals(suppliers.schneider!),
  )!;
  now.push(
    {
      _id: formatRequestId(++reqSeq),
      sku: sku("IS-M12"),
      qty: 4,
      requested_by: store[1],
      requested_by_name: SUPPLIERS.schneider.name,
      requested_by_role: "store",
      supplier_id: suppliers.schneider,
      channel: "counter",
      via: "app",
      status: "pending",
      kind: "receive",
      ref: schneiderPo._id,
      created_at: ago(0, 1.5),
    },
    {
      _id: formatRequestId(++reqSeq),
      sku: sku("TRB-32208"),
      qty: 4,
      requested_by: store[1],
      requested_by_name: "Suresh Fitter",
      requested_by_role: "store",
      customer_id: customers["Suresh Fitter"],
      machine: "CNC Lathe 2",
      channel: "whatsapp",
      via: "app",
      status: "rejected",
      kind: "issue",
      created_at: ago(1, 4),
      approvals: [
        {
          role: "manager",
          ok: false,
          via: "app",
          user_id: managers[0],
          reason: "Check the old one first",
          decided_at: ago(1, 3),
        },
      ],
    },
    {
      _id: formatRequestId(++reqSeq),
      sku: sku("SPK-NGK7"),
      qty: 8,
      requested_by: store[0],
      requested_by_name: "Raju Mechanic",
      requested_by_role: "store",
      customer_id: customers["Raju Mechanic"],
      machine: "Forklift 3",
      channel: "counter",
      via: "app",
      status: "cancelled",
      kind: "issue",
      created_at: ago(2, 6),
    },
  );
  await IssueRequest.insertMany(now);

  const countLines = r2.map((c) => {
    const expected = balanceAt.get(c)!(new Date(countAt.getTime() - 1));
    const short = c === sku("BRG-6305") ? 2 : 0;
    return {
      sku: c,
      expected,
      counted: expected - short,
      cost: PARTS[Number(c.slice(3)) - 1]!.cost,
      counted_by: store[0],
      counted_at: countAt,
    };
  });
  const electrical = PARTS.flatMap((s, i) =>
    s.category === "Electrical" ? [code(i)] : [],
  );
  await StockCount.insertMany([
    {
      _id: "CNT-001",
      name: "Rack R2 count",
      scope_type: "location",
      scope_value: "R2",
      status: "approved",
      lines: countLines,
      created_by: managers[0],
      approved_by: owner,
      approved_at: countAt,
      accuracy_pct: Math.round(
        ((countLines.length - 1) / countLines.length) * 100,
      ),
      variance_net: -190,
      variance_gross: 190,
      created_at: at(25, 9),
    },
    {
      _id: "CNT-002",
      name: "Electrical spares",
      scope_type: "category",
      scope_value: "Electrical",
      status: "open",
      created_by: managers[0],
      created_at: ago(1, 6),
      lines: electrical.map((c, k) => ({
        sku: c,
        expected: finals.get(c)!,
        cost: PARTS[Number(c.slice(3)) - 1]!.cost,
        ...(k < 2
          ? {
              counted: finals.get(c)! - (k === 1 ? 1 : 0),
              counted_by: store[1],
              counted_at: ago(0, 5),
            }
          : {}),
      })),
    },
  ]);

  await ReorderRequest.insertMany([
    {
      sku: sku("CL-5L"),
      qty: 20,
      status: "open",
      requested_by: store[0],
      note: "CNC line is using more this month",
      created_at: ago(0, 6),
      updated_at: ago(0, 6),
    },
    {
      sku: sku("RC-16"),
      qty: 10,
      status: "open",
      requested_by: store[1],
      created_at: ago(2),
      updated_at: ago(2),
    },
    {
      sku: sku("BP-F-220"),
      qty: 24,
      status: "ordered",
      requested_by: store[0],
      created_at: ago(4),
      updated_at: ago(3, 3),
    },
  ]);

  // Invoices as uploads: email intake is not switched on for the demo.
  const boschOpen = poDocs.find(
    (d) => d.stage === "ordered" && d.supplier_id.equals(suppliers.bosch!),
  )!;
  const gatesOpen = poDocs.find((d) => d.stage === "transit")!;
  const posted = poDocs.filter(
    (d) => d.stage === "received" && d.received_at! > at(50),
  );
  const inv = (
    supplier: string,
    no: string,
    kind: string,
    status: string,
    t: Date,
    lines: {
      description: string;
      sku: string | null;
      qty: number;
      rate: number;
      hsn?: string;
      gst?: number;
    }[],
    extra: object = {},
  ): object => ({
    supplier_name: supplier,
    supplier_name_lc: supplier.toLowerCase(),
    invoice_no: no,
    invoice_date: t,
    kind,
    status,
    received_from: "upload",
    created_at: t,
    lines: lines.map((l) => ({
      description: l.description,
      sku: l.sku,
      qty: l.qty,
      rate: d128(l.rate),
      hsn: l.hsn,
      gst_rate: l.gst,
    })),
    total_before_tax: d128(lines.reduce((sum, l) => sum + l.qty * l.rate, 0)),
    ...extra,
  });
  const name = (s: string): string => PARTS[Number(s.slice(3)) - 1]!.name;
  const supplierName = (id: Types.ObjectId): string =>
    Object.entries(SUPPLIERS).find(([k]) => suppliers[k]!.equals(id))![1].name;
  await InvoiceDraft.insertMany([
    inv(
      "Bosch India",
      "BI/25-26/1042",
      "tax",
      "staged",
      ago(0, 2),
      [
        {
          description: "BRAKE PAD SET FRONT BP-F-220",
          sku: null,
          qty: 24,
          rate: 640,
          hsn: "8708",
          gst: 28,
        },
        {
          description: "CLUTCH PLATE CP-9920",
          sku: null,
          qty: 6,
          rate: 2150,
          hsn: "8708",
          gst: 28,
        },
      ],
      {
        po_id: boschOpen._id,
        read_at: null,
        auto_read: { at: ago(0, 2), lines: 2 },
      },
    ),
    inv(
      "Gates Unitta India",
      "GU/PI/3381",
      "proforma",
      "staged",
      ago(1, 2),
      [
        {
          description: "Poly-V belt 8PK",
          sku: null,
          qty: 20,
          rate: 410,
          hsn: "4010",
          gst: 18,
        },
      ],
      { po_id: gatesOpen._id, read_at: ago(1) },
    ),
    ...posted.map((po, k) =>
      inv(
        supplierName(po.supplier_id),
        `INV-25-${String(4100 + k * 37)}`,
        "tax",
        "posted",
        po.received_at!,
        po.lines.map((l) => ({
          description: name(l.sku),
          sku: l.sku,
          qty: l.qty,
          rate: l.rate,
          gst: l.gst_rate,
        })),
        { po_id: po._id, posted_at: po.received_at, read_at: po.received_at },
      ),
    ),
    inv(
      "Shree Ganesh Traders",
      "SGT-221",
      "tax",
      "rejected",
      ago(12),
      [{ description: "Bearing 6305 (loose)", sku: null, qty: 30, rate: 70 }],
      { read_at: ago(12) },
    ),
  ]);

  await raiseCounter("issue_seq", reqSeq);
  await raiseCounter("po_seq", poSeq);
  await raiseCounter("count_seq", 2);
  await raiseCounter("part_seq", PARTS.length);
  await recomputeAll();
  logger.info(
    {
      parts: PARTS.length,
      requests: reqSeq,
      orders: poSeq,
      moves: moves.length,
    },
    "Client demo data is in. Demo users sign in with Demo@1234. Do not run this on a server real people use.",
  );
  await disconnect();
}

main().catch((err: unknown) => {
  logger.error({ err }, "Failed to seed client demo data");
  process.exit(1);
});
