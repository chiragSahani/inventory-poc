import type { NextFunction, Request, Response } from "express";

import { pushPublicKey, subscribePush, unsubscribePush } from "../services/push.service.js";
import { sendOk } from "../util/response.util.js";

type Handler = (req: Request, res: Response) => Promise<void>;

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

export const getPushKeyController = wrap(async (_req, res) => {
  sendOk(res, pushPublicKey());
});

export const subscribePushController = wrap(async (req, res) => {
  const { endpoint, keys } = res.locals.validated as { endpoint: string; keys: { p256dh: string; auth: string } };
  await subscribePush(me(req), { endpoint, p256dh: keys.p256dh, auth: keys.auth });
  sendOk(res, { subscribed: true });
});

export const unsubscribePushController = wrap(async (req, res) => {
  const { endpoint } = res.locals.validated as { endpoint: string };
  await unsubscribePush(me(req), endpoint);
  sendOk(res, { subscribed: false });
});
