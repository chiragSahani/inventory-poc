import { Schema, model, type InferSchemaType } from "mongoose";

// The original PDF or photo of an invoice, kept so it can be checked beside the lines read from it.
const invoiceFileSchema = new Schema(
  {
    data: { type: Buffer, required: true },
    type: { type: String, required: true },
    name: { type: String },
    size: { type: Number, required: true },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: false },
    collection: "invoice_files",
  },
);

export type InvoiceFileDoc = InferSchemaType<typeof invoiceFileSchema>;
export const InvoiceFile = model("InvoiceFile", invoiceFileSchema);
