import { LoginFailure } from "../models/LoginFailure.js";

export interface AttemptCharge {
  count: number;
  lockedUntil: Date | null;
}

export async function chargeAttempt(
  key: string,
  now: Date,
  windowMs: number,
): Promise<AttemptCharge> {
  const windowEnd = new Date(now.getTime() + windowMs);
  const lock = { $ifNull: ["$locked_until", null] };
  const window = { $ifNull: ["$window_ends", null] };
  const reset = {
    $or: [
      { $and: [{ $ne: [lock, null] }, { $lte: [lock, now] }] },
      {
        $and: [
          { $eq: [lock, null] },
          { $or: [{ $eq: [window, null] }, { $lte: [window, now] }] },
        ],
      },
    ],
  };
  const doc = await LoginFailure.findOneAndUpdate(
    { _id: key },
    [
      {
        $set: {
          count: {
            $cond: [reset, 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }],
          },
          window_ends: { $cond: [reset, windowEnd, window] },
          locked_until: { $cond: [reset, null, lock] },
          expires_at: {
            $cond: [reset, windowEnd, { $ifNull: ["$expires_at", windowEnd] }],
          },
        },
      },
    ],
    { upsert: true, new: true },
  );
  return { count: doc?.count ?? 1, lockedUntil: doc?.locked_until ?? null };
}

export async function lockAttempts(key: string, until: Date): Promise<void> {
  await LoginFailure.updateOne(
    { _id: key },
    { $set: { locked_until: until }, $max: { expires_at: until } },
  );
}

export async function clearAttempts(key: string): Promise<void> {
  await LoginFailure.deleteOne({ _id: key });
}
