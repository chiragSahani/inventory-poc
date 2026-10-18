import { z } from "zod";

import { MAX_BULK_ROWS } from "../lib/sheets/bulk-plan.js";

const column = z.number().int().min(0).max(49);
const cell = z.union([z.string().max(500), z.number(), z.null()]);

const mappingSchema = z.strictObject({
  fields: z
    .strictObject({
      name: column,
      code: column.optional(),
      partNo: column.optional(),
      category: column.optional(),
      department: column.optional(),
      rack: column.optional(),
      qty: column,
      minStock: column.optional(),
      tracking: column.optional(),
      vendors: column.optional(),
      price: column.optional(),
    })
    .refine((f) => new Set(Object.values(f)).size === Object.values(f).length, {
      message: "Each field needs its own column.",
    }),
});

const rowsSchema = z
  .array(
    z.strictObject({
      row: z.number().int().min(1).max(1_048_576),
      cells: z.array(cell).max(50),
    }),
  )
  .min(1, "The sheet has no rows.")
  .max(
    MAX_BULK_ROWS,
    "The sheet has more than 5,000 rows. Split it into smaller files.",
  );

export const bulkValidateSchema = z.strictObject({
  rows: rowsSchema,
  mapping: mappingSchema,
});

export const bulkImportSchema = z.strictObject({
  rows: rowsSchema,
  mapping: mappingSchema,
  onExisting: z.enum(["update", "skip"], {
    error: "Choose update or skip for parts that already exist.",
  }),
});
