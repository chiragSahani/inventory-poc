import { z } from "zod";

import { DEPARTMENTS } from "../lib/departments.js";
import { objectIdSchema, positiveMoneySchema } from "./common.validator.js";

const text200 = z.string().trim().min(1).max(200);
const leadDays = z.number().int().min(0).max(365);
const minStock = z.number().int().min(0).max(1_000_000);
const lifeDays = z.number().int().min(0).max(100_000);
const criticality = z.enum(["Vital", "Essential", "Desirable"]);
const tracking = z.enum(["bulk", "serial"]);
const department = z.enum(DEPARTMENTS, { error: `Department must be one of: ${DEPARTMENTS.join(", ")}.` });
const requiredPrice = z
  .number({ error: (iss) => (iss.input === undefined ? "Enter the price." : "Price must be a number.") })
  .pipe(positiveMoneySchema("Price"));

const count = z.number().int().min(0).max(1_000_000);
const extras = {
  department: department.optional(),
  brand: text200.optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  subCategory: text200.optional(),
  compatible: z.array(text200).max(30).optional(),
  hsn: z.string().regex(/^\d{4,8}$/, "HSN code is 4 to 8 digits.").optional(),
  gstRate: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)]).optional(),
  unit: z.enum(["pcs", "set", "litre", "metre", "kg"]).optional(),
  packSize: z.number().int().min(1).max(1_000_000).optional(),
  maxStock: count.optional(),
  bin: text200.optional(),
  supplierPartNo: text200.optional(),
  moq: z.number().int().min(1).max(1_000_000).optional(),
  imageIds: z.array(objectIdSchema).max(5, "Use at most 5 images.").optional(),
};

const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/;

export const createPartSchema = z.strictObject({
  sku: z
    .string()
    .regex(
      SKU_RE,
      "Part code can use letters, numbers, dot, dash and underscore, up to 20 characters.",
    )
    .optional(),
  name: text200,
  partNo: text200.optional(),
  category: text200.optional(),
  machine: text200.optional(),
  rack: text200.optional(),
  leadDays: leadDays.optional(),
  minStock: minStock.optional(),
  lifeDays: lifeDays.optional(),
  criticality: criticality.optional(),
  tracking: tracking.optional(),
  supplierId: objectIdSchema.optional(),
  supplierIds: z.array(objectIdSchema).max(20).optional(),
  price: requiredPrice,
  openingStock: z.number().int().min(0).max(1_000_000).default(0),
  ...extras,
});

function clearable(label: string): z.ZodNullable<z.ZodString> {
  return z
    .string()
    .trim()
    .min(1, `${label} can't be empty; send null to clear it.`)
    .max(200)
    .nullable();
}

export const updatePartSchema = z
  .strictObject({
    name: text200.optional(),
    partNo: clearable("Part number").optional(),
    category: clearable("Category").optional(),
    department: department.nullable().optional(),
    machine: clearable("Machine").optional(),
    rack: clearable("Rack").optional(),
    leadDays: leadDays.nullable().optional(),
    minStock: minStock.nullable().optional(),
    lifeDays: lifeDays.nullable().optional(),
    criticality: criticality.nullable().optional(),
    tracking: tracking.optional(),
    supplierId: objectIdSchema.nullable().optional(),
    supplierIds: z.array(objectIdSchema).max(20).optional(),
    price: positiveMoneySchema("Price").optional(),
    brand: clearable("Brand").optional(),
    description: z.string().trim().min(1).max(2000).nullable().optional(),
    subCategory: clearable("Sub-category").optional(),
    compatible: extras.compatible.nullable(),
    hsn: extras.hsn.nullable(),
    gstRate: extras.gstRate.nullable(),
    unit: extras.unit.nullable(),
    packSize: extras.packSize.nullable(),
    maxStock: extras.maxStock.nullable(),
    bin: clearable("Bin").optional(),
    supplierPartNo: clearable("Supplier part number").optional(),
    moq: extras.moq.nullable(),
    imageIds: extras.imageIds.nullable(),
    sku: z.never({ error: "The part code can't be changed." }).optional(),
    onHand: z
      .never({ error: "Stock can't be set here. Record a stock move instead." })
      .optional(),
    printedAt: z
      .never({ error: "This is set when labels are printed." })
      .optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Send at least one field to change.",
  });

export const partSearchQuerySchema = z.object({
  q: z
    .string()
    .refine((v) => !/\p{Cc}/u.test(v), {
      message: "Search text has characters that can't be used.",
    })
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  ids: z
    .string()
    .max(7000)
    .transform((v) => v.split(",").filter((id) => id !== ""))
    .pipe(z.array(z.string().max(64)).max(100, "Ask for up to 100 codes at a time."))
    .optional(),
  filter: z
    .enum(["all", "unprinted", "low", "out"], {
      error: "Use filter=all, unprinted, low or out.",
    })
    .default("all"),
  category: z.string().trim().min(1).max(200).optional(),
  department: department.optional(),
  vendor: objectIdSchema.optional(),
  sort: z
    .enum(["name", "code", "category", "onHand", "stock", "label"], {
      error: "Use sort=name, code, category, onHand, stock or label.",
    })
    .default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const listPartsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
