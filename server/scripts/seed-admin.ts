import bcrypt from "bcryptjs";
import { z } from "zod";

import { connect, disconnect } from "../src/lib/db.js";
import { logger } from "../src/lib/logger.js";
import {
  createUser,
  findByEmailWithPasswordHash,
} from "../src/repositories/user.repository.js";

async function main(): Promise<void> {
  const name = process.env.ADMIN_NAME;
  const phone = process.env.ADMIN_PHONE;
  const password = process.env.ADMIN_PASSWORD;
  if (!name || !phone || !password) {
    throw new Error(
      "ADMIN_NAME, ADMIN_PHONE, ADMIN_EMAIL and ADMIN_PASSWORD are required to seed the admin.",
    );
  }
  const parsedEmail = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email())
    .safeParse(process.env.ADMIN_EMAIL);
  if (!parsedEmail.success) {
    throw new Error("ADMIN_EMAIL is required and must be a valid email.");
  }
  const email = parsedEmail.data;

  await connect();

  const existing = await findByEmailWithPasswordHash(email);
  if (existing) {
    logger.info(`Admin ${email} already exists. Nothing to do.`);
    await disconnect();
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await createUser({
    name,
    role: "admin",
    waPhone: phone,
    email,
    passwordHash,
    active: true,
  });
  logger.info(`Admin ${email} created.`);
  await disconnect();
  process.exit(0);
}

main().catch((err: unknown) => {
  logger.error({ err }, "Failed to seed admin");
  process.exit(1);
});
