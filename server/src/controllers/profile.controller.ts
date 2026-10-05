import type { NextFunction, Request, Response } from "express";

import {
  deleteAccount,
  getServices,
  getStoreSettings,  saveStoreSettings,
  transferAdmin,
} from "../services/account.service.js";
import {
  changePassword,
  getAvatar,
  getNotifications,
  getProfile,
  listSessions,
  removeAvatar,
  setAvatar,
  signOutOthers,
  signOutSession,
  updateNotifications,
  updateProfile,
} from "../services/profile.service.js";
import { clearRefreshCookie } from "../util/refresh-cookie.util.js";
import { sendBinary, sendOk } from "../util/response.util.js";
import type { UpdateProfileInput } from "../types/profile.types.js";

type Handler = (req: Request, res: Response) => Promise<void>;

// Every handler below is wrapped the same way: errors go to the error middleware.
const wrap =
  (fn: Handler) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

const me = (req: Request): string => String(req.user?.sub);
const validated = <T>(res: Response): T => res.locals.validated as T;

export const getProfileController = wrap(async (req, res) => {
  sendOk(res, await getProfile(me(req), req.user?.sid));
});

export const updateProfileController = wrap(async (req, res) => {
  sendOk(res, await updateProfile(me(req), validated<UpdateProfileInput>(res), req.user?.sid));
});

export const changePasswordController = wrap(async (req, res) => {
  const { current, next } = validated<{ current: string; next: string }>(res);
  await changePassword(me(req), req.user?.sid, current, next);
  sendOk(res, { changed: true });
});

export const getNotificationsController = wrap(async (req, res) => {
  sendOk(res, await getNotifications(me(req)));
});

export const updateNotificationsController = wrap(async (req, res) => {
  sendOk(res, await updateNotifications(me(req), validated(res)));
});

export const listSessionsController = wrap(async (req, res) => {
  sendOk(res, await listSessions(me(req), req.user?.sid));
});

export const signOutSessionController = wrap(async (req, res) => {
  await signOutSession(me(req), req.user?.sid, String(req.params.id));
  sendOk(res, { signedOut: true });
});

export const signOutOthersController = wrap(async (req, res) => {
  await signOutOthers(me(req), req.user?.sid);
  sendOk(res, { signedOut: true });
});

export const deleteAccountController = wrap(async (req, res) => {
  await deleteAccount(me(req));
  clearRefreshCookie(res);
  sendOk(res, { deleted: true });
});

export const transferAdminController = wrap(async (req, res) => {
  const { userId, password } = validated<{ userId: string; password: string }>(res);
  await transferAdmin(me(req), userId, password);
  sendOk(res, { transferred: true });
});

export const getStoreController = wrap(async (_req, res) => {
  sendOk(res, await getStoreSettings());
});

export const saveStoreController = wrap(async (_req, res) => {
  sendOk(res, await saveStoreSettings(validated(res)));
});

export const uploadAvatarController = wrap(async (req, res) => {
  await setAvatar(me(req), res.locals.avatar as { data: Buffer; type: string; name: string });
  sendOk(res, { saved: true });
});

export const removeAvatarController = wrap(async (req, res) => {
  await removeAvatar(me(req));
  sendOk(res, { removed: true });
});

export const getAvatarController = wrap(async (req, res) => {
  const { data, type } = await getAvatar(me(req));
  sendBinary(res, data, type, { "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" });
});

export const getServicesController = wrap(async (_req, res) => {
  sendOk(res, await getServices());
});
