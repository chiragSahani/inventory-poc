import { Types } from "mongoose";
import request from "supertest";
import { expect, it } from "vitest";

import { app } from "../app.js";
import { signToken } from "../lib/jwt.js";
import { AppUser } from "../models/AppUser.js";
import { Part } from "../models/Part.js";
import { Customer } from "../models/Customer.js";
import { Supplier } from "../models/Supplier.js";
import type { Role } from "../types/auth.types.js";

export const ALL_ROLES: Role[] = [
  "admin",
  "manager",
  "store",
  "mechanic",
  "supplier",
];

export const uid = (): string => new Types.ObjectId().toHexString();

export async function bearer(role: Role, id: string = uid()): Promise<string> {
  return `Bearer ${await signToken(id, role)}`;
}

let phone = 9100000000;

export async function supplierBearer(
  supplierId: string | undefined,
  active = true,
): Promise<string> {
  const u = await AppUser.create({
    name: "Sup",
    role: "supplier",
    wa_phone: String(phone++),
    password_hash: "x",
    supplier_id: supplierId,
    active,
  });
  return bearer("supplier", u._id.toString());
}

export async function seedSupplier(name = "Acme"): Promise<string> {
  return (await Supplier.create({ name })).id as string;
}

export async function seedCustomer(name = "Walk-in Customer"): Promise<string> {
  const existing = await Customer.findOne({ name, active: true });
  return (existing ?? (await Customer.create({ name }))).id as string;
}

/** Fills in the customer (stock out) or vendor (stock in) the app route now requires. */
export async function withParty(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (body.kind === "receive") {
    if (body.supplierId) return body;
    const vendor = await Supplier.findOne({ name: "Test Vendor" });
    return { ...body, supplierId: (vendor ?? (await Supplier.create({ name: "Test Vendor" }))).id as string };
  }
  return body.customerId ? body : { ...body, customerId: await seedCustomer() };
}

export async function seedPart(sku = "P-1"): Promise<void> {
  await Part.updateOne(
    { _id: sku },
    { $setOnInsert: { name: `Part ${sku}`, criticality: "Essential" } },
    { upsert: true },
  );
}

export function call(
  method: "get" | "post" | "patch",
  path: string,
  token?: string,
  body?: unknown,
): request.Test {
  const req = request(app)[method](path);
  if (token) req.set("Authorization", token);
  return body === undefined ? req : req.send(body as object);
}

export type RouteCase = [
  method: "get" | "post" | "patch",
  path: string,
  allowed: Role[],
];

export function roleMatrix(cases: RouteCase[]): void {
  it.each(cases)(
    "should return 401 without a token on %s %s",
    async (method, path) => {
      expect((await call(method, path)).status).toBe(401);
    },
  );
  it.each(
    cases.flatMap(([m, p, allowed]) =>
      ALL_ROLES.filter((r) => !allowed.includes(r)).map(
        (r) => [m, p, r] as const,
      ),
    ),
  )("should return 403 on %s %s for %s", async (method, path, role) => {
    const res = await call(method, path, await bearer(role), {});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });
}

export function expectClean(body: unknown): void {
  const text = JSON.stringify(body);
  expect(text).not.toContain('"_id"');
  expect(text).not.toContain('"__v"');
}
