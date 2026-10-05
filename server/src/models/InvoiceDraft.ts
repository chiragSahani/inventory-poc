import { Schema, model, type InferSchemaType } from "mongoose";

const lineSchema = new Schema(
  {
    description: { type: String, required: true },
    sku: { type: String, default: null },
    qty: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "qty must be an integer",
      },
    },
    rate: { type: Schema.Types.Decimal128, default: null },
    hsn: { type: String },
    gst_rate: { type: Number },
    // How sure the automatic match was, when the person kept it. Absent when they picked the part.
    confidence: { type: Number },
  },
  { _id: false },
);

const invoiceDraftSchema = new Schema(
  {
    supplier_name: { type: String, required: true },
    supplier_name_lc: { type: String, required: true },
    gstin: { type: String },
    invoice_no: { type: String, required: true },
    invoice_date: { type: Date },
    lines: { type: [lineSchema], default: [] },
    total_before_tax: { type: Schema.Types.Decimal128 },
    media_id: { type: String },
    received_from: { type: String },
    po_id: { type: String },
    // Every order the invoice covers. po_id stays as the first of them for older records and the mailbox.
    po_ids: { type: [String], default: undefined },
    status: {
      type: String,
      enum: ["staged", "duplicate", "posted", "rejected"],
      default: "staged",
    },
    posted_at: { type: Date },
    kind: {
      type: String,
      enum: ["tax", "proforma", "unknown"],
      default: "unknown",
    },
    read_at: { type: Date, default: null },
    // Set when the lines were read out of the file by the reader, or it tried and could not.
    auto_read: {
      type: new Schema({ at: { type: Date, required: true }, lines: { type: Number, default: 0 }, error: { type: String } }, { _id: false }),
    },
    saved_at: { type: Date },
    replaced_by: { type: String },
    file_id: { type: Schema.Types.ObjectId, ref: "InvoiceFile" },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "invoice_drafts",
  },
);

invoiceDraftSchema.index(
  { supplier_name_lc: 1, invoice_no: 1 },
  { unique: true, partialFilterExpression: { status: "posted" } },
);
invoiceDraftSchema.index({ created_at: -1 });
invoiceDraftSchema.index({ status: 1, read_at: 1, created_at: -1 });

export type InvoiceDraftDoc = InferSchemaType<typeof invoiceDraftSchema>;
export const InvoiceDraft = model("InvoiceDraft", invoiceDraftSchema);
