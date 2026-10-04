import type { DbSession } from "../lib/db.js";
import { Counter } from "../models/Counter.js";

export async function bumpCounter(
  key: string,
  session?: DbSession,
): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session },
  );
  return doc.seq;
}

export async function raiseCounter(
  key: string,
  floor: number,
  session?: DbSession,
): Promise<void> {
  await Counter.updateOne(
    { _id: key },
    { $max: { seq: floor } },
    { upsert: true, session },
  );
}

export async function bumpCounterBy(
  key: string,
  amount: number,
  session?: DbSession,
): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: amount } },
    { upsert: true, new: true, session },
  );
  return doc.seq;
}

export async function readCounter(key: string): Promise<number> {
  const doc = await Counter.findById(key).lean<{ seq: number } | null>();
  return doc?.seq ?? 0;
}
