import { Schema, model, type InferSchemaType } from "mongoose";

// Numbers worked out from the ledger, one row per part. Rebuilt every night and after each stock movement, so
// it can always be thrown away and recomputed. Nothing here is a source of truth.
const partInsightSchema = new Schema(
  {
    _id: { type: String, required: true },
    avg_daily_usage: { type: Number, required: true },
    std_daily_usage: { type: Number, required: true },
    usage_pattern: { type: String, required: true },
    usage_confidence: { type: String, required: true },
    last_issue_at: { type: Date, default: null },
    lead_time_days: { type: Number, required: true },
    lead_time_source: { type: String, enum: ["learned", "part", "default"], required: true },
    safety_stock: { type: Number, required: true },
    reorder_point: { type: Number, required: true },
    suggested_order_qty: { type: Number, required: true },
    days_of_cover: { type: Number, default: null },
    on_hand: { type: Number, required: true },
    on_order: { type: Number, required: true },
    abc: { type: String, enum: ["A", "B", "C"], required: true },
    movement_class: { type: String, enum: ["fast", "slow", "dead"], required: true },
    avg_cost: { type: Number, default: null },
    stock_value: { type: Number, required: true },
    annual_value: { type: Number, required: true },
    computed_at: { type: Date, required: true },
  },
  { collection: "part_insights", _id: false },
);

partInsightSchema.index({ abc: 1 });
partInsightSchema.index({ days_of_cover: 1 });

export type PartInsightDoc = InferSchemaType<typeof partInsightSchema>;
export const PartInsight = model("PartInsight", partInsightSchema);
