import { Schema, model, type InferSchemaType } from "mongoose";

// A photo of a part. Uploaded before the part is saved, so it is not tied to a part until the part lists its id.
const partImageSchema = new Schema(
  {
    data: { type: Buffer, required: true },
    type: { type: String, required: true },
    name: { type: String },
    size: { type: Number, required: true },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: false },
    collection: "part_images",
  },
);

export type PartImageDoc = InferSchemaType<typeof partImageSchema>;
export const PartImage = model("PartImage", partImageSchema);
