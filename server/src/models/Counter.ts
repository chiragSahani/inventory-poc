import { Schema, model, type InferSchemaType } from "mongoose";

const counterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { collection: "counters", _id: false },
);

export type CounterDoc = InferSchemaType<typeof counterSchema>;
export const Counter = model("Counter", counterSchema);
