import type { NextFunction, Request, Response } from "express";

import { IdempotencyKey } from "../models/IdempotencyKey.js";
import { sendError } from "../util/response.util.js";
import "../types/express.types.js";

const KEY_RE = /^[A-Za-z0-9_-]{8,100}$/;

async function release(userId: string, key: string): Promise<void> {
  await IdempotencyKey.deleteOne({ user_id: userId, key, state: "started" });
}

async function settle(userId: string, key: string, code: number, body: unknown): Promise<void> {
  await IdempotencyKey.updateOne(
    { user_id: userId, key },
    { $set: { state: "done", status_code: code, body } },
  );
}

// With an Idempotency-Key header, a repeat of the same request returns the first answer and does
// nothing twice. Only successful answers are kept: a failed attempt frees the key for a corrected retry.
// Runs after requireAuth, before validation.
export async function idempotent(req: Request, res: Response, next: NextFunction): Promise<void> {
  const key = req.header("idempotency-key");
  const userId = req.user?.sub;
  if (!key || !userId) return next();
  if (!KEY_RE.test(key)) {
    sendError(res, 400, "BAD_IDEMPOTENCY_KEY", "The Idempotency-Key is not valid.");
    return;
  }
  try {
    await IdempotencyKey.create({ user_id: userId, key });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) return next(err);
    const found = await IdempotencyKey.findOne({ user_id: userId, key });
    if (found?.state === "done") {
      res.status(found.status_code ?? 200).set("Idempotent-Replayed", "true").json(found.body);
      return;
    }
    sendError(res, 409, "REQUEST_IN_PROGRESS", "This request is already being saved.");
    return;
  }
  const send = res.json.bind(res);
  res.json = (body: unknown): Response => {
    const done = res.statusCode >= 200 && res.statusCode < 300 ? settle(userId, key, res.statusCode, body) : release(userId, key);
    void done.finally(() => send(body));
    return res;
  };
  next();
}
