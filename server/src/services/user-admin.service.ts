import { createHash, randomBytes } from "node:crypto";

import bcrypt from "bcryptjs";
import type { HydratedDocument } from "mongoose";

import { config } from "../lib/env.js";
import { logger } from "../lib/logger.js";
import { sendMail } from "../lib/mailer.js";
import type { AppUserDoc } from "../models/AppUser.js";
import { revokeUserTokens } from "../repositories/refresh-token.repository.js";
import {
  countByRole,
  deleteUserById,
  findByLiveInvite,
  insertInvitedUser,
  listDirectory,
  setInvite,
  setPasswordFromInvite,
  updateUserFields,
} from "../repositories/user-admin.repository.js";
import { findByEmail, findUserById } from "../repositories/user.repository.js";
import type {
  DirectoryQuery,
  InviteInput,
  UserChanges,
  UserDto,
} from "../types/user-admin.types.js";
import { AppError } from "../util/app-error.js";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type UserDoc = HydratedDocument<AppUserDoc>;

export function toUserDto(u: UserDoc): UserDto {
  let status: UserDto["status"] = "active";
  if (!u.active) status = "disabled";
  else if (u.invite_expires_at) status = "invited";
  return {
    id: String(u._id),
    name: u.name,
    email: u.email ?? null,
    role: u.role,
    status,
    lastActiveAt: u.last_active_at ? u.last_active_at.toISOString() : null,
  };
}

const notFound = (): AppError =>
  new AppError("NOT_FOUND", 404, "User not found.");
const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

function newInvite(): { token: string; hash: string; expiresAt: Date } {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    hash: hashToken(token),
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  };
}

async function mailLink(
  user: { name: string; email: string },
  token: string,
  kind: "invite" | "reset",
): Promise<void> {
  const link = `${config.WEB_ORIGIN}/invite/${token}`;
  const text =
    kind === "invite"
      ? `Hi ${user.name}, you've been added to the Accretion Industries spare parts app. Set your password here: ${link}\n\nThe link works for 7 days.`
      : `Hi ${user.name}, use this link to set a new password: ${link}\n\nThe link works for 7 days. If you didn't expect this, ask your admin.`;
  try {
    await sendMail({
      to: user.email,
      subject:
        kind === "invite"
          ? "Set your password for Accretion Industries"
          : "Set a new password for Accretion Industries",
      text,
    });
  } catch (err) {
    if ((err as { code?: unknown }).code === "MAIL_NOT_CONFIGURED")
      throw new AppError(
        "MAIL_NOT_SET_UP",
        503,
        "Email isn't set up on the server yet, so the link can't be sent. Add the email settings, then try again.",
      );
    logger.warn(
      { event: "mail.failed", reason: (err as Error).message },
      "mail.failed",
    );
    throw new AppError(
      "MAIL_FAILED",
      502,
      "Couldn't send the email. Check the address and try again in a minute.",
    );
  }
}

export async function listUsers(query: DirectoryQuery): Promise<{
  items: UserDto[];
  totals: Record<string, number>;
}> {
  const [docs, byRole] = await Promise.all([
    listDirectory(query),
    countByRole(),
  ]);
  const all = Object.values(byRole).reduce((a, b) => a + b, 0);
  return {
    items: docs.map(toUserDto),
    totals: { all, manager: byRole.manager ?? 0, store: byRole.store ?? 0 },
  };
}

export async function inviteUser(input: InviteInput): Promise<UserDto> {
  if (await findByEmail(input.email))
    throw new AppError(
      "EMAIL_TAKEN",
      409,
      "Someone already uses this email. Search for them in the list.",
    );
  const invite = newInvite();
  let user: UserDoc;
  try {
    user = await insertInvitedUser({
      ...input,
      inviteHash: invite.hash,
      inviteExpiresAt: invite.expiresAt,
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
      throw new AppError(
        "EMAIL_TAKEN",
        409,
        "Someone already uses this email.",
      );
    throw err;
  }
  try {
    await mailLink(input, invite.token, "invite");
  } catch (err) {
    await deleteUserById(String(user._id));
    throw err;
  }
  logger.info(
    { event: "user.invited", userId: String(user._id) },
    "user.invited",
  );
  return toUserDto(user);
}

export async function resendLink(id: string): Promise<{ message: string }> {
  const user = await findUserById(id);
  if (!user) throw notFound();
  if (!user.active)
    throw new AppError("USER_DISABLED", 409, `Enable ${user.name} first.`);
  if (!user.email)
    throw new AppError("NO_EMAIL", 409, `${user.name} has no email address.`);
  const invited = Boolean(user.invite_expires_at);
  const invite = newInvite();
  await setInvite(id, invite.hash, invite.expiresAt);
  await mailLink(
    { name: user.name, email: user.email },
    invite.token,
    invited ? "invite" : "reset",
  );
  logger.info({ event: "user.link_sent", userId: id }, "user.link_sent");
  return {
    message: invited
      ? `Invite sent again to ${user.email}.`
      : `Password reset link sent to ${user.email}.`,
  };
}

function changeMessage(name: string, changes: UserChanges): string {
  if (changes.disabled === true) return `${name} is disabled and signed out.`;
  if (changes.disabled === false) return `${name} can sign in again.`;
  return changes.role === "manager"
    ? `${name} is now a manager.`
    : `${name} is now a storekeeper.`;
}

export async function updateUser(
  id: string,
  changes: UserChanges,
  actorId: string,
): Promise<{ user: UserDto; message: string }> {
  if (id === actorId)
    throw new AppError("FORBIDDEN", 403, "You can't change your own account.");
  const current = await findUserById(id);
  if (!current) throw notFound();
  if (current.role === "admin")
    throw new AppError(
      "OWNER_LOCKED",
      409,
      "The owner's account can't be changed or disabled.",
    );
  const set: { role?: string; active?: boolean } = {};
  if (changes.role) set.role = changes.role;
  if (changes.disabled !== undefined) set.active = !changes.disabled;
  const updated = await updateUserFields(id, set);
  if (!updated) throw notFound();
  if (changes.disabled === true) await revokeUserTokens(id, new Date());
  logger.info({ event: "user.updated", userId: id }, "user.updated");
  return {
    user: toUserDto(updated),
    message: changeMessage(updated.name, changes),
  };
}

export async function acceptInvite(
  token: string,
  password: string,
): Promise<{ email: string | null }> {
  const hash = hashToken(token);
  const user = await findByLiveInvite(hash, new Date());
  const invalid = new AppError(
    "INVITE_INVALID",
    400,
    "This link has expired or was already used. Ask your admin to send a new one.",
  );
  if (!user) throw invalid;
  const saved = await setPasswordFromInvite(
    String(user._id),
    hash,
    await bcrypt.hash(password, 10),
  );
  if (!saved) throw invalid;
  logger.info(
    { event: "user.invite_accepted", userId: String(user._id) },
    "user.invite_accepted",
  );
  return { email: user.email ?? null };
}
