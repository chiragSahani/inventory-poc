import type { PartErrors, PartValues } from "../../lib/partEditor";

/** What every card of the part form gets: the values, the errors to show, and how to change a value. */
export interface FormApi {
  values: PartValues;
  errors: PartErrors;
  set: <K extends keyof PartValues>(key: K, value: PartValues[K]) => void;
  blur: (field: keyof PartValues) => () => void;
}
