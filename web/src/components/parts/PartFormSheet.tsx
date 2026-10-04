import { useState, type FormEvent, type ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HttpError } from "../../lib/http";
import { createPart, updatePart, type Part } from "../../lib/parts";
import {
  changedBody,
  createBody,
  emptyValues,
  validate,
  valuesFromPart,
  type FormErrors,
  type FormValues,
  type Mode,
} from "../../lib/partForm";
import { Banner, PrimaryButton, Spinner } from "../Buttons";
import { Field, Segmented } from "../Field";
import { Sheet } from "../Sheet";

interface Props {
  mode: Mode;
  part?: Part;
  /** A scanned code that had no part: the new part is created with this code. */
  code?: string;
  onClose: () => void;
  onSaved: (part: Part) => void;
}

const CRITICALITY = [
  { value: "Vital", label: "Vital" },
  { value: "Essential", label: "Essential" },
  { value: "Desirable", label: "Desirable" },
  { value: "", label: "Not set" },
] as const;
const TRACKING = [
  { value: "bulk", label: "One QR on the bin" },
  { value: "serial", label: "QR on every piece" },
] as const;

export function PartFormSheet({ mode, part, code, onClose, onSaved }: Props): ReactElement {
  const client = useQueryClient();
  const [initial] = useState<FormValues>(() => (part ? valuesFromPart(part) : emptyValues));
  const [values, setValues] = useState<FormValues>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);

  const save = useMutation<Part, HttpError, FormValues>({
    mutationFn: (v) =>
      mode === "add" || !part ? createPart(code ? { ...createBody(v), sku: code } : createBody(v)) : updatePart(part.sku, changedBody(initial, v)),
    onSuccess: (saved) => {
      void client.invalidateQueries({ queryKey: ["parts"] });
      onSaved(saved);
    },
    onError: (err) => setBanner(err.message),
  });

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]): void => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const text = (
    key: keyof FormValues,
    label: string,
    extra: { type?: string; inputMode?: "numeric" | "decimal" } = {},
  ): ReactElement => (
    <Field
      id={`f-${key}`}
      label={label}
      value={values[key]}
      error={errors[key]}
      {...extra}
      onChange={(e) => set(key, e.target.value as never)}
    />
  );

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (save.isPending) return;
    setBanner(null);
    const found = validate(values, mode);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (mode === "edit" && Object.keys(changedBody(initial, values)).length === 0) return onClose();
    save.mutate(values);
  };

  return (
    <Sheet title={mode === "add" ? "Add part" : "Edit part"} onClose={onClose}>
      <form noValidate onSubmit={submit} className="grid gap-4">
        {banner ? <Banner text={banner} /> : null}
        {code ? <p className="m-0 text-[15px] text-label-2">Code: <span className="font-mono">{code}</span></p> : null}
        {text("name", "Part name *")}
        {text("partNo", "Part number")}
        {mode === "add" ? text("openingStock", "Opening stock *", { inputMode: "numeric" }) : null}
        <div className="grid gap-4 md:grid-cols-2">
          {text("category", "Category")}
          {text("machine", "Machine")}
          {text("rack", "Rack")}
          {text("price", "Price (₹)", { inputMode: "decimal" })}
          {text("leadDays", "Lead time (days)", { inputMode: "numeric" })}
          {text("minStock", "Minimum stock", { inputMode: "numeric" })}
          {text("lifeDays", "Expected life (days)", { inputMode: "numeric" })}
        </div>
        <Segmented
          label="Criticality"
          value={values.criticality}
          options={[...CRITICALITY]}
          onChange={(v) => set("criticality", v)}
        />
        <Segmented
          label="Tracking"
          value={values.tracking}
          options={[...TRACKING]}
          onChange={(v) => set("tracking", v)}
          hint="One QR on the bin suits most parts. Pick every piece only when each piece needs its own history."
        />
        <PrimaryButton
          type="submit"
          disabled={save.isPending}
          aria-busy={save.isPending}
          className="mt-2 w-full"
        >
          {save.isPending ? <Spinner /> : null}
          {mode === "add" ? "Add part" : "Save changes"}
        </PrimaryButton>
      </form>
    </Sheet>
  );
}
