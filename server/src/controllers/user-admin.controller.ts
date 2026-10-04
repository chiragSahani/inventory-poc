import type { NextFunction, Request, RequestHandler, Response } from "express";

import { listMechanics } from "../services/scan.service.js";
import {
  acceptInvite,
  inviteUser,
  listUsers,
  resendLink,
  updateUser,
} from "../services/user-admin.service.js";
import type {
  DirectoryQuery,
  InviteInput,
  UserChanges,
} from "../types/user-admin.types.js";
import { AppError } from "../util/app-error.js";
import { sendOk } from "../util/response.util.js";

function handler(run: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    run(req, res).catch(next);
  };
}

function actor(req: Request): string {
  if (!req.user) throw new AppError("UNAUTHORIZED", 401, "Please log in again.");
  return req.user.sub;
}

export const usersIndexController = handler(async (req, res) => {
  const query = res.locals.validated as DirectoryQuery;
  if (req.user?.role !== "admin" || query.role === "mechanic") {
    const items = await listMechanics();
    sendOk(res, items, { page: 1, limit: items.length, total: items.length });
    return;
  }
  const { items, totals } = await listUsers(query);
  sendOk(res, items, { page: 1, limit: items.length, total: items.length, totals });
});

export const inviteUserController = handler(async (_req, res) => {
  sendOk(res, await inviteUser(res.locals.validated as InviteInput), null, 201);
});

export const resendLinkController = handler(async (req, res) => {
  sendOk(res, await resendLink(String(req.params.id)));
});

export const patchUserController = handler(async (req, res) => {
  const changes = res.locals.validated as UserChanges;
  sendOk(res, await updateUser(String(req.params.id), changes, actor(req)));
});

export const acceptInviteController = handler(async (_req, res) => {
  const { token, password } = res.locals.validated as { token: string; password: string };
  sendOk(res, await acceptInvite(token, password));
});
