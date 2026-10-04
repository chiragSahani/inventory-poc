export interface AddValues {
  name: string;
  partNo: string;
  /** "" for none, NEW_CATEGORY while a new name is typed, otherwise an existing category. */
  category: string;
  newCategory: string;
  rack: string;
  qty: number;
  reorderAt: number;
  code: string;
  /** small: one label for the box, counted by hand. big: its own label on each piece. */
  tracking: "bulk" | "serial";
  /** Ids of the vendors that supply this part. */
  vendorIds: string[];
}

export type AddErrors = Partial<Record<"name" | "newCategory" | "code", string>>;

export const NEW_CATEGORY = "__new__";
export const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/;
const MAX = 200;

export const categoryOf = (v: AddValues): string => (v.category === NEW_CATEGORY ? v.newCategory.trim() : v.category);

/** `taken` is the answer of the live check on the code: true when another part already uses it. */
export function validateAdd(v: AddValues, taken: boolean): AddErrors {
  const errors: AddErrors = {};
  if (v.name.trim() === "") errors.name = "Enter the part name.";
  else if (v.name.trim().length > MAX) errors.name = "Keep the name under 200 characters.";
  if (v.category === NEW_CATEGORY && v.newCategory.trim() === "") errors.newCategory = "Enter the new category, or pick one from the list.";
  else if (v.newCategory.trim().length > MAX) errors.newCategory = "Keep the category under 200 characters.";
  const code = v.code.trim();
  if (code === "") errors.code = "Enter a code.";
  else if (!CODE_RE.test(code)) errors.code = "Use letters, numbers, dot, dash or underscore, up to 20 characters.";
  else if (taken) errors.code = `Code ${code} is used by another part.`;
  return errors;
}
