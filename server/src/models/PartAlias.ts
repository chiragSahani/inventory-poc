import { Schema, model, type InferSchemaType } from "mongoose";

// What a supplier calls a part on their invoices, learned when someone matches a line by hand.
const partAliasSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    part_id: { type: String, required: true },
    uses: { type: Number, default: 1 },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, collection: "part_aliases" },
);

export type PartAliasDoc = InferSchemaType<typeof partAliasSchema>;
export const PartAlias = model("PartAlias", partAliasSchema);
