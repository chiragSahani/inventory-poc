import { z } from "zod";

export const printLabelsSchema = z
  .strictObject({
    skus: z
      .array(z.string().min(1).max(64))
      .min(1, "Choose at least one part.")
      .max(500, "Print up to 500 labels at a time.")
      .optional(),
    filter: z.enum(["unprinted", "all"]).optional(),
    size: z.enum(["thermal", "a4"]),
    markPrinted: z.boolean().default(true),
  })
  .refine((v) => (v.skus === undefined) !== (v.filter === undefined), {
    message: "Send either skus or filter, not both.",
  });

export const partLabelQuerySchema = z.object({
  size: z.enum(["thermal", "a4"]).default("thermal"),
  preview: z.enum(["0", "1"]).optional(),
});

export const labelsPrintedSchema = z.strictObject({
  partIds: z
    .array(z.string().min(1).max(64))
    .min(1, "Choose at least one part.")
    .max(500, "Mark up to 500 labels at a time."),
});
