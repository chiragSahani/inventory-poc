import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { Part } from "../models/Part.js";
import { Supplier } from "../models/Supplier.js";
import { bearer, call, seedSupplier, uid } from "../test/route-helpers.js";

const del = async (id: string, role: "admin" | "manager" | "store" = "admin") =>
  request(app).delete(`/api/suppliers/${id}`).set("Authorization", await bearer(role));
const patch = async (id: string, body: object, role: "admin" | "manager" | "store" | "mechanic" = "admin") =>
  call("patch", `/api/suppliers/${id}`, await bearer(role), body);

describe("blacklisting a vendor", () => {
  it("should blacklist with a reason and reinstate, for the owner only", async () => {
    const id = await seedSupplier("Porwal Tech Corp");
    expect((await patch(id, { blacklisted: true }, "manager")).status).toBe(403);
    expect((await patch(id, { blacklisted: true }, "store")).status).toBe(403);
    expect((await patch(id, { blacklisted: true }, "mechanic")).status).toBe(403);
    const out = await patch(id, { blacklisted: true, blacklistReason: "Late deliveries" });
    expect(out.body.data).toMatchObject({ blacklisted: true, blacklistReason: "Late deliveries" });
    const back = await patch(id, { blacklisted: false }, "admin");
    expect(back.body.data.blacklisted).toBe(false);
    expect(back.body.data.blacklistReason).toBeUndefined();
  });

  it("should list vendors with their status and how many parts each supplies", async () => {
    const lohia = await seedSupplier("Lohia Corp");
    const porwal = await seedSupplier("Porwal Tech Corp");
    await Part.create([
      { _id: "SP-0001", name: "Roller cap", supplier_ids: [lohia, porwal] },
      { _id: "SP-0002", name: "Pivot pin", supplier_ids: [lohia] },
      { _id: "SP-0003", name: "Old part", supplier_id: porwal },
    ]);
    await patch(porwal, { blacklisted: true });
    const res = await call("get", "/api/suppliers", await bearer("manager"));
    const byName = Object.fromEntries(res.body.data.map((v: { name: string }) => [v.name, v]));
    expect(byName["Lohia Corp"]).toMatchObject({ blacklisted: false, partCount: 2 });
    expect(byName["Porwal Tech Corp"]).toMatchObject({ blacklisted: true, partCount: 2 });
  });

  it("should refuse a purchase order to a blacklisted vendor", async () => {
    const id = await seedSupplier("New Long India");
    await Part.create({ _id: "SP-0001", name: "Seal" });
    await patch(id, { blacklisted: true });
    const res = await call("post", "/api/purchase-orders", await bearer("manager"), { supplierId: id, lines: [{ sku: "SP-0001", qty: 2 }] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SUPPLIER_BLACKLISTED");
  });
});

describe("deleting a vendor", () => {
  it("should delete a vendor with no orders, for the admin only, and take it off the parts", async () => {
    const id = await seedSupplier("Gone Ltd");
    await Part.create({ _id: "SP-0001", name: "Seal", supplier_ids: [id], supplier_id: id });
    expect((await del(id, "manager")).status).toBe(403);
    expect((await del(id, "store")).status).toBe(403);
    expect((await del(id)).status).toBe(200);
    expect(await Supplier.findById(id)).toBeNull();
    const part = await Part.findById("SP-0001").lean();
    expect(part?.supplier_ids).toEqual([]);
    expect(part?.supplier_id).toBeUndefined();
    expect((await del(id)).status).toBe(404);
  });

  it("should refuse a vendor that has been ordered from, and say to blacklist it", async () => {
    const id = await seedSupplier("Lohia Corp");
    await Part.create({ _id: "SP-0001", name: "Seal" });
    await call("post", "/api/purchase-orders", await bearer("manager"), { supplierId: id, lines: [{ sku: "SP-0001", qty: 1 }] });
    const res = await del(id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SUPPLIER_HAS_HISTORY");
    expect(res.body.error.message).toContain("Blacklist it instead");
  });
});

describe("parts and vendors", () => {
  it("should save several vendors on a part, and refuse unknown or blacklisted ones", async () => {
    const [a, b] = [await seedSupplier("Lohia Corp"), await seedSupplier("Porwal Tech Corp")];
    const token = await bearer("admin");
    const made = await call("post", "/api/parts", token, { price: 100, name: "Roller cap", openingStock: 0, supplierIds: [a, b] });
    expect(made.status).toBe(201);
    expect(made.body.data.supplierIds.sort()).toEqual([a, b].sort());
    expect((await call("post", "/api/parts", token, { price: 100, name: "X", openingStock: 0, supplierIds: [uid()] })).status).toBe(404);
    await patch(b, { blacklisted: true });
    const bad = await call("post", "/api/parts", token, { price: 100, name: "Y", openingStock: 0, supplierIds: [b] });
    expect(bad.status).toBe(409);
    const edited = await call("patch", `/api/parts/${made.body.data.sku}`, token, { supplierIds: [a] });
    expect(edited.body.data.supplierIds).toEqual([a]);
  });

  it("should filter the list by vendor, counting the older single supplier", async () => {
    const [a, b] = [await seedSupplier("Lohia Corp"), await seedSupplier("Porwal Tech Corp")];
    await Part.create([
      { _id: "SP-0001", name: "One", supplier_ids: [a, b] },
      { _id: "SP-0002", name: "Two", supplier_ids: [b] },
      { _id: "SP-0003", name: "Three", supplier_id: a },
      { _id: "SP-0004", name: "Four" },
    ]);
    const token = await bearer("mechanic");
    const skus = async (id: string): Promise<string[]> =>
      (await call("get", `/api/parts?vendor=${id}`, token)).body.data.items.map((i: { sku: string }) => i.sku).sort();
    expect(await skus(a)).toEqual(["SP-0001", "SP-0003"]);
    expect(await skus(b)).toEqual(["SP-0001", "SP-0002"]);
    expect((await call("get", "/api/parts?vendor=nope", token)).status).toBe(400);
  });
});

describe("importing the Vendors column", () => {
  // Column D is the price; every row costs 450.
  const mapping = { fields: { name: 0, qty: 1, vendors: 2, price: 3 } };
  const run = async (path: string, cells: (string | number | null)[][], onExisting = "update") =>
    call("post", `/api/parts/import${path}`, await bearer("admin"), {
      rows: cells.map((c, i) => ({ row: i + 2, cells: [...c, 450] })),
      mapping,
      ...(path === "" ? { onExisting } : {}),
    });

  it("should link vendors by name, ignoring case and splitting on commas and semicolons", async () => {
    const [a, b] = [await seedSupplier("Lohia Corp"), await seedSupplier("Porwal Tech Corp")];
    const res = await run("", [["Roller cap", 3, "lohia corp; Porwal Tech Corp"], ["Pin", 1, null]]);
    const [first, second] = res.body.data.newPartIds as string[];
    expect((await Part.findById(first))?.supplier_ids.map(String).sort()).toEqual([a, b].sort());
    expect((await Part.findById(second))?.supplier_ids).toEqual([]);
  });

  it("should flag a vendor that is not set up or is blacklisted, in plain words", async () => {
    const id = await seedSupplier("Porwal Tech Corp");
    await patch(id, { blacklisted: true });
    const res = await run("/validate", [["Roller cap", 3, "Nobody Ltd"], ["Pin", 1, "Porwal Tech Corp"]]);
    expect(res.body.data.problems).toEqual([
      expect.objectContaining({ row: 2, field: "vendors", message: "Vendor Nobody Ltd is not set up.", fix: "Add the vendor under Vendors first, or fix the spelling." }),
      expect.objectContaining({ row: 3, field: "vendors", message: "Vendor Porwal Tech Corp is blacklisted." }),
    ]);
    expect(res.body.data.ready).toBe(0);
  });

  it("should replace the vendors of an existing part when the column is there, and leave them when it is not", async () => {
    const [a, b] = [await seedSupplier("Lohia Corp"), await seedSupplier("Porwal Tech Corp")];
    await Part.create({ _id: "SP-0001", name: "Roller cap", supplier_ids: [a], price: "450.00" });
    await run("", [["Roller cap", 0, "Porwal Tech Corp"]]);
    expect((await Part.findById("SP-0001"))?.supplier_ids.map(String)).toEqual([b]);
    await call("post", "/api/parts/import", await bearer("admin"), { rows: [{ row: 2, cells: ["Roller cap", 0] }], mapping: { fields: { name: 0, qty: 1 } }, onExisting: "update" });
    expect((await Part.findById("SP-0001"))?.supplier_ids.map(String)).toEqual([b]);
  });
});
