import { Schema, model, type InferSchemaType } from "mongoose";

const settingSchema = new Schema(
  {
    _id: { type: String, required: true },
    value: { type: Schema.Types.Mixed },
  },
  { collection: "settings", _id: false },
);

export type SettingDoc = InferSchemaType<typeof settingSchema>;
export const Setting = model("Setting", settingSchema);
