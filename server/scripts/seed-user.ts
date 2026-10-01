import bcrypt from "bcryptjs";
import { z } from "zod";

import { connect, disconnect } from "../src/lib/db.js";
import { logger } from "../src/lib/logger.js";
import { findSupplierById } from "../src/repositories/supplier.repository.js";
import {
  createUser,
  findByPhoneWithPasswordHash,
} from "../src/repositories/user.repository.js";

const envSchema = z.object({
  USER_NAME: z.string().trim().min(1),
  USER_PHONE: z.string().trim().min(1),
  USER_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  USER_PASSWORD: z.string().min(1),
  USER_ROLE: z.enum(["admin", "manager", "store", "mechanic", "supplier"]),
  USER_SUPPLIER_ID: z.string().trim().optional(),
});

async function main(): Promise<void> {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      "USER_NAME, USER_PHONE, USER_EMAIL, USER_PASSWORD and USER_ROLE are required and must be valid.",
    );
  }
  const env = parsed.data;
  if (env.USER_ROLE === "supplier" && !env.USER_SUPPLIER_ID) {
    throw new Error("USER_SUPPLIER_ID is required when USER_ROLE is supplier.");
  }

  await connect();

  if (env.USER_ROLE === "supplier" && env.USER_SUPPLIER_ID) {
    const supplier = await findSupplierById(env.USER_SUPPLIER_ID);
    if (!supplier)
      throw new Error("USER_SUPPLIER_ID does not match a supplier.");
  }

  const existing = await findByPhoneWithPasswordHash(env.USER_PHONE);
  if (existing) {
    logger.info(`User ${env.USER_PHONE} already exists. Nothing to do.`);
    await disconnect();
    process.exit(0);
  }

  await createUser({
    name: env.USER_NAME,
    role: env.USER_ROLE,
    waPhone: env.USER_PHONE,
    email: env.USER_EMAIL,
    passwordHash: await bcrypt.hash(env.USER_PASSWORD, 10),
    active: true,
    supplierId: env.USER_ROLE === "supplier" ? env.USER_SUPPLIER_ID : undefined,
  });
  logger.info(`User ${env.USER_PHONE} created.`);
  await disconnect();
  process.exit(0);
}

main().catch((err: unknown) => {
  logger.error({ err }, "Failed to seed user");
  process.exit(1);
});
