import { isObjectIdOrHexString, type HydratedDocument } from "mongoose";

import { PartImage, type PartImageDoc } from "../models/PartImage.js";

export async function insertPartImage(file: { data: Buffer; type: string; name: string }): Promise<string> {
  const doc = await PartImage.create({ ...file, size: file.data.length });
  return String(doc._id);
}

export async function findPartImage(id: string): Promise<HydratedDocument<PartImageDoc> | null> {
  if (!isObjectIdOrHexString(id)) return null;
  return PartImage.findById(id);
}

export async function countPartImages(ids: string[]): Promise<number> {
  return PartImage.countDocuments({ _id: { $in: ids } });
}

export async function deletePartImage(id: string): Promise<void> {
  if (isObjectIdOrHexString(id)) await PartImage.deleteOne({ _id: id });
}
