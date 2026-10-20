import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({ calls: [] as { endpoint: string; title: string; body: string }[], gone: new Set<string>() }));

vi.mock("../lib/push.js", () => ({
  pushEnabled: () => true,
  vapidPublicKey: () => "public-key",
  sendPush: async (to: { endpoint: string }, m: { title: string; body: string }) => {
    sent.calls.push({ endpoint: to.endpoint, title: m.title, body: m.body });
    return sent.gone.has(to.endpoint) ? "gone" : "sent";
  },
}));

import { AppUser } from "../models/AppUser.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { PartInsight } from "../models/PartInsight.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { PushSubscription } from "../models/PushSubscription.js";
import { StockMove } from "../models/StockMove.js";
import { saveSubscription } from "../repositories/push-subscription.repository.js";
import { recomputeParts } from "./insight.service.js";
import { alertOverdueOrders, alertRequestCreated, alertRequestDecided, alertStock } from "./push.service.js";

let phone = 9300000000;

async function person(role: string, over: Record<string, unknown> = {}): Promise<string> {
  const u = await AppUser.create({ name: role, role, wa_phone: String(phone++), password_hash: "x", ...over });
  const id = u._id.toString();
  await saveSubscription(id, { endpoint: `https://fcm.googleapis.com/fcm/send/${role}-${id}`, p256dh: "k", auth: "a" });
  return id;
}

const who = (): string[] => sent.calls.map((c) => c.endpoint.split("/").pop()!.split("-")[0]!).sort();

beforeEach(() => {
  sent.calls = [];
  sent.gone.clear();
});

describe("alertRequestCreated", () => {
  it("should tell the owner and managers about a storekeeper's request, not the storekeeper", async () => {
    const store = await person("store");
    await person("admin");
    await person("manager");
    await person("manager", { notify_in_app: { request_created: false } });
    await person("manager", { active: false });
    await IssueRequest.create({ _id: "REQ-0001", sku: "P-1", qty: 2, requested_by: store, status: "pending" });
    await alertRequestCreated({ id: "REQ-0001", status: "pending", partName: "Bearing", qty: 2, requestedBy: store, requesterRole: "store" }, 0);
    expect(who()).toEqual(["admin", "manager"]);
    expect(sent.calls[0]!.body).toBe("REQ-0001: 2 × Bearing. Tap to approve or decline.");
  });

  it("should tell only the owner about a manager's request", async () => {
    const manager = await person("manager");
    await person("admin");
    await IssueRequest.create({ _id: "REQ-0002", sku: "P-1", qty: 1, requested_by: manager, status: "pending" });
    await alertRequestCreated({ id: "REQ-0002", status: "pending", partName: "Bearing", qty: 1, requestedBy: manager, requesterRole: "manager" }, 0);
    expect(who()).toEqual(["admin"]);
  });

  it("should stay quiet when the request was approved straight away or taken back", async () => {
    const store = await person("store");
    await person("admin");
    await alertRequestCreated({ id: "REQ-0003", status: "approved", partName: "Bearing", qty: 1, requestedBy: store }, 0);
    await IssueRequest.create({ _id: "REQ-0004", sku: "P-1", qty: 1, requested_by: store, status: "cancelled" });
    await alertRequestCreated({ id: "REQ-0004", status: "pending", partName: "Bearing", qty: 1, requestedBy: store }, 0);
    expect(sent.calls).toHaveLength(0);
  });
});

describe("alertRequestDecided", () => {
  it("should tell the storekeeper who asked, and nobody else", async () => {
    await Part.create({ _id: "P-1", name: "Bearing" });
    const store = await person("store");
    await person("store");
    await person("admin");
    await IssueRequest.create({ _id: "REQ-0005", sku: "P-1", qty: 3, requested_by: store, status: "approved", requested_by_role: "store" });
    await alertRequestDecided("REQ-0005", 0);
    expect(sent.calls).toEqual([{ endpoint: expect.stringContaining(store), title: "Request approved", body: "REQ-0005: 3 × Bearing was approved." }]);
  });

  it("should stay quiet when the decision was undone or the requester was a manager", async () => {
    const store = await person("store");
    const manager = await person("manager");
    await IssueRequest.create({ _id: "REQ-0006", sku: "P-1", qty: 1, requested_by: store, status: "pending" });
    await IssueRequest.create({ _id: "REQ-0007", sku: "P-1", qty: 1, requested_by: manager, status: "rejected", requested_by_role: "manager" });
    await alertRequestDecided("REQ-0006", 0);
    await alertRequestDecided("REQ-0007", 0);
    expect(sent.calls).toHaveLength(0);
  });
});

describe("alertStock", () => {
  it("should tell the store about parts running out, but not about low parts", async () => {
    await person("admin");
    await person("store");
    await alertStock([{ sku: "P-1", name: "Bearing", onHand: 0, level: "out" }]);
    expect(who()).toEqual(["admin", "store"]);
    expect(sent.calls[0]).toMatchObject({ title: "Out of stock", body: "Bearing has run out." });
    sent.calls = [];
    await alertStock([
      { sku: "P-1", name: "Bearing", onHand: 2, level: "low" },
      { sku: "P-2", name: "Belt", onHand: 1, level: "low" },
    ]);
    expect(who()).toEqual(["admin"]);
    expect(sent.calls[0]).toMatchObject({ title: "Order now", body: "2 parts are down to their reorder level." });
  });

  it("should forget a phone the push service says is gone", async () => {
    const admin = await person("admin");
    sent.gone.add(`https://fcm.googleapis.com/fcm/send/admin-${admin}`);
    await alertStock([{ sku: "P-1", name: "Bearing", onHand: 0, level: "out" }]);
    expect(await PushSubscription.countDocuments()).toBe(0);
  });
});

describe("recomputeParts", () => {
  it("should report a part that just dropped to its reorder level, once", async () => {
    await Part.create({ _id: "P-1", name: "Bearing", min_stock: 5 });
    await StockMove.create({ sku: "P-1", qty: 10, type: "opening" });
    expect(await recomputeParts(["P-1"])).toEqual([]);
    await StockMove.create({ sku: "P-1", qty: -6, type: "issue" });
    expect(await recomputeParts(["P-1"])).toEqual([{ sku: "P-1", name: "Bearing", onHand: 4, level: "low" }]);
    await StockMove.create({ sku: "P-1", qty: -1, type: "issue" });
    expect(await recomputeParts(["P-1"])).toEqual([]);
    expect(await PartInsight.countDocuments()).toBe(1);
  });
});

describe("alertOverdueOrders", () => {
  it("should announce only orders that became overdue today", async () => {
    await person("admin");
    await person("store");
    const now = new Date("2026-10-20T03:30:00.000Z");
    await PurchaseOrder.create({ _id: "PO-001", stage: "ordered", expected_on: new Date("2026-10-19T00:00:00.000Z") });
    await PurchaseOrder.create({ _id: "PO-002", stage: "ordered", expected_on: new Date("2026-10-15T00:00:00.000Z") });
    await PurchaseOrder.create({ _id: "PO-003", stage: "received", expected_on: new Date("2026-10-19T00:00:00.000Z") });
    await alertOverdueOrders(now);
    expect(who()).toEqual(["admin"]);
    expect(sent.calls[0]!.body).toBe("PO-001 was due yesterday and hasn't fully arrived.");
  });
});
