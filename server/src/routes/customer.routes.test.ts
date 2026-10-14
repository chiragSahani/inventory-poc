import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { IssueRequest } from "../models/IssueRequest.js";
import { Part } from "../models/Part.js";
import { PurchaseOrder } from "../models/PurchaseOrder.js";
import { StockMove } from "../models/StockMove.js";
import { bearer, seedCustomer, seedSupplier, uid } from "../test/route-helpers.js";
import type { Role } from "../types/auth.types.js";

const call = async (
  method: "get" | "post" | "patch" | "delete",
  path: string,
  role: Role,
  body?: object,
): Promise<request.Response> => {
  const req = request(app)[method](path).set("Authorization", await bearer(role));
  return body ? req.send(body) : req;
};

async function seedStock(): Promise<void> {
  await Part.create({ _id: "P-1", name: "Bearing", criticality: "Essential" });
  await StockMove.create({ sku: "P-1", qty: 10, type: "receive" });
}

describe("customers CRUD", () => {
  it("should let the owner create a customer", async () => {
    const res = await call("post", "/api/customers", "admin", { name: " Rahul Motors ", phone: "98765" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: "Rahul Motors", phone: "98765" });
    expect(typeof res.body.data.createdAt).toBe("string");
    expect(res.body.data).not.toHaveProperty("email");
  });

  it("should return 409 CUSTOMER_EXISTS when the name repeats in another case", async () => {
    await call("post", "/api/customers", "admin", { name: "Rahul Motors" });
    const res = await call("post", "/api/customers", "admin", { name: "rahul MOTORS" });
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({ code: "CUSTOMER_EXISTS", message: "A customer with this name already exists." });
  });

  it("should free the name when the customer was deleted", async () => {
    const made = await call("post", "/api/customers", "admin", { name: "Old Co" });
    expect((await call("delete", `/api/customers/${made.body.data.id}`, "admin")).status).toBe(200);
    expect((await call("post", "/api/customers", "admin", { name: "Old Co" })).status).toBe(201);
  });

  it("should reject unknown fields and an empty name with 400", async () => {
    expect((await call("post", "/api/customers", "admin", { name: "A", extra: 1 })).status).toBe(400);
    expect((await call("post", "/api/customers", "admin", { name: "  " })).status).toBe(400);
  });

  it("should list active customers by name with a paged search when q is given", async () => {
    await call("post", "/api/customers", "admin", { name: "Beta Works", phone: "111" });
    await call("post", "/api/customers", "admin", { name: "Alpha (Pvt) Ltd", phone: "222" });
    const gone = await call("post", "/api/customers", "admin", { name: "Alpha Gone" });
    await call("delete", `/api/customers/${gone.body.data.id}`, "admin");
    const all = await call("get", "/api/customers?limit=1", "store");
    expect(all.body.data).toMatchObject({ total: 2, page: 1, limit: 1 });
    expect(all.body.data.items.map((c: { name: string }) => c.name)).toEqual(["Alpha (Pvt) Ltd"]);
    expect(all.body.data.items[0]).not.toHaveProperty("phone");
    const byName = await call("get", "/api/customers?q=beta", "manager");
    expect(byName.body.data.items).toHaveLength(1);
    const byPhone = await call("get", "/api/customers?q=222", "admin");
    expect(byPhone.body.data.items[0].name).toBe("Alpha (Pvt) Ltd");
    expect((await call("get", "/api/customers?q=.*", "admin")).body.data.total).toBe(0);
  });

  it("should read one customer and return 404 for an unknown or deleted id", async () => {
    const id = await seedCustomer("Solo");
    expect((await call("get", `/api/customers/${id}`, "manager")).body.data.name).toBe("Solo");
    expect((await call("get", `/api/customers/${uid()}`, "manager")).status).toBe(404);
    expect((await call("get", "/api/customers/nope", "manager")).status).toBe(404);
    await call("delete", `/api/customers/${id}`, "admin");
    expect((await call("get", `/api/customers/${id}`, "manager")).status).toBe(404);
  });

  it("should let the owner update a customer and return 409 when the new name is taken", async () => {
    const id = await seedCustomer("First");
    await seedCustomer("Second");
    const ok = await call("patch", `/api/customers/${id}`, "admin", { notes: "Pays on 30 days" });
    expect(ok.body.data).toMatchObject({ name: "First", notes: "Pays on 30 days" });
    const dup = await call("patch", `/api/customers/${id}`, "admin", { name: "second" });
    expect(dup.status).toBe(409);
    expect((await call("patch", `/api/customers/${id}`, "admin", {})).status).toBe(400);
  });

  it("should return 403 when anyone but the owner adds, updates or deletes, and when the store opens one", async () => {
    const id = await seedCustomer("Locked");
    for (const role of ["manager", "store"] as const) {
      expect((await call("post", "/api/customers", role, { name: "New" })).status).toBe(403);
      expect((await call("patch", `/api/customers/${id}`, role, { name: "X" })).status).toBe(403);
    }
    expect((await call("get", `/api/customers/${id}`, "store")).status).toBe(403);
    expect((await call("delete", `/api/customers/${id}`, "manager")).status).toBe(403);
    expect((await call("get", "/api/customers", "mechanic")).status).toBe(403);
    expect((await call("post", "/api/customers", "supplier", { name: "Y" })).status).toBe(403);
  });

  it("should return 401 without a token", async () => {
    expect((await request(app).get("/api/customers")).status).toBe(401);
  });
});

describe("stock out needs a customer", () => {
  const issue = async (role: Role, body: object): Promise<request.Response> =>
    call("post", "/api/issue-requests", role, { sku: "P-1", qty: 2, ...body });

  it("should return 400 when customerId is missing", async () => {
    await seedStock();
    const res = await issue("store", {});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toContain("Choose the customer this is for.");
  });

  it("should return 404 when the customer is unknown or deleted", async () => {
    await seedStock();
    const res = await issue("store", { customerId: uid() });
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Customer not found.");
    const id = await seedCustomer("Gone");
    await call("delete", `/api/customers/${id}`, "admin");
    expect((await issue("store", { customerId: id })).status).toBe(404);
  });

  it("should save the customer and show its name on the request and the requests list", async () => {
    await seedStock();
    const id = await seedCustomer("Rahul Motors");
    const res = await issue("store", { customerId: id, requestedByName: "Ignored" });
    expect(res.status).toBe(201);
    const stored = await IssueRequest.findById(res.body.data.id);
    expect(stored?.customer_id?.toString()).toBe(id);
    expect(stored?.requested_by_name).toBe("Rahul Motors");
    const list = await call("get", "/api/requests", "admin");
    expect(list.body.data[0]).toMatchObject({ mechanic: "Rahul Motors", customer: { id, name: "Rahul Motors" } });
    expect(list.body.data[0]).not.toHaveProperty("vendor");
  });

  it("should write customer_id on the move when the owner issues directly", async () => {
    await seedStock();
    const id = await seedCustomer("Rahul Motors");
    expect((await issue("admin", { customerId: id })).status).toBe(201);
    const move = await StockMove.findOne({ type: "issue" });
    expect(move?.customer_id?.toString()).toBe(id);
  });

  it("should write customer_id on the move when the owner approves a pending request", async () => {
    await seedStock();
    const id = await seedCustomer("Rahul Motors");
    const made = await issue("store", { customerId: id });
    await call("post", `/api/issue-requests/${made.body.data.id}/decision`, "manager", { approve: true });
    const move = await StockMove.findOne({ type: "issue" });
    expect(move?.customer_id?.toString()).toBe(id);
  });
});

describe("stock in needs a vendor", () => {
  const receive = async (body: object): Promise<request.Response> =>
    call("post", "/api/issue-requests", "store", { sku: "P-1", qty: 3, kind: "receive", ...body });

  it("should return 400 when no vendor and no order is given", async () => {
    await seedStock();
    const res = await receive({});
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Choose the vendor this came from.");
  });

  it("should return 404 when the vendor is unknown", async () => {
    await seedStock();
    const res = await receive({ supplierId: uid() });
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Vendor not found.");
  });

  it("should save the vendor and put it on the move and the list row when approved", async () => {
    await seedStock();
    const id = await seedSupplier("Acme Spares");
    const made = await receive({ supplierId: id });
    expect(made.status).toBe(201);
    expect((await IssueRequest.findById(made.body.data.id))?.supplier_id?.toString()).toBe(id);
    const row = await call("get", "/api/requests", "admin");
    expect(row.body.data[0].vendor).toEqual({ id, name: "Acme Spares" });
    await call("post", `/api/issue-requests/${made.body.data.id}/decision`, "manager", { approve: true });
    const move = await StockMove.findOne({ type: "receive", qty: 3 });
    expect(move?.supplier_id?.toString()).toBe(id);
  });

  it("should take the vendor from the order when a PO ref is given", async () => {
    await seedStock();
    const id = await seedSupplier("Acme Spares");
    await PurchaseOrder.create({ _id: "PO-0007", supplier_id: id, lines: [{ sku: "P-1", qty: 3 }], stage: "ordered" });
    const made = await receive({ ref: "PO-0007" });
    expect(made.status).toBe(201);
    expect((await IssueRequest.findById(made.body.data.id))?.supplier_id?.toString()).toBe(id);
    expect((await receive({ ref: "PO-0007", supplierId: id })).status).toBe(201);
  });

  it("should return 400 when the vendor differs from the order's vendor", async () => {
    await seedStock();
    const id = await seedSupplier("Acme Spares");
    const other = await seedSupplier("Other Co");
    await PurchaseOrder.create({ _id: "PO-0007", supplier_id: id, lines: [{ sku: "P-1", qty: 3 }], stage: "ordered" });
    const res = await receive({ ref: "PO-0007", supplierId: other });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("This order is from a different vendor.");
  });
});
