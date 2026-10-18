import type { ReactElement } from "react";
import { canSeeMoney } from "../../lib/auth";
import { DEPARTMENTS, type Department } from "../../lib/departments";
import { GST_RATES, NEW_CATEGORY, UNITS, type PartValues } from "../../lib/partEditor";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";
import { ChipInput } from "./ChipInput";
import { FormCard } from "./FormCard";
import type { FormApi } from "./form";

type TextKey = {
  [K in keyof PartValues]: PartValues[K] extends string ? K : never;
}[keyof PartValues];

interface Extra {
  mono?: boolean;
  inputMode?: "numeric" | "decimal";
  hint?: string;
  required?: boolean;
  readOnly?: boolean;
}

export function Text({ form, name, label, ...extra }: { form: FormApi; name: TextKey; label: string } & Extra): ReactElement {
  const { values, errors, set, blur } = form;
  return (
    <TextField
      label={label}
      value={values[name]}
      error={errors[name]}
      onChange={(e) => set(name, e.target.value as never)}
      onBlur={blur(name)}
      autoComplete="off"
      requiredMark={extra.required}
      aria-required={extra.required || undefined}
      {...extra}
    />
  );
}

export function BasicsCard({ form }: { form: FormApi }): ReactElement {
  const { values, errors, set, blur } = form;
  return (
    <FormCard title="Basics">
      <Text form={form} name="name" label="Part name" required />
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <Text form={form} name="partNo" label="Part number" mono />
        <Text form={form} name="brand" label="Brand or manufacturer" />
      </div>
      <div>
        <label htmlFor="part-description" className="block t-small-medium text-(--text-secondary)">
          Description
        </label>
        <textarea
          id="part-description"
          rows={4}
          value={values.description}
          onChange={(e) => set("description", e.target.value)}
          onBlur={blur("description")}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? "part-description-note" : undefined}
          className="mt-1 block w-full rounded-(--radius-lg) border border-(--border-strong) bg-(--bg-surface) px-3 py-2 font-[inherit] t-body text-(--text-primary)"
        />
        {errors.description ? (
          <p id="part-description-note" className="m-0 mt-1 t-caption text-(--danger-fg)">
            {errors.description}
          </p>
        ) : null}
      </div>
    </FormCard>
  );
}

export function ClassificationCard({ form, categories }: { form: FormApi; categories: string[] }): ReactElement {
  const { values, set } = form;
  return (
    <FormCard title="Classification">
      <Select
        label="Department"
        value={values.department}
        placeholder="No department"
        onChange={(v) => set("department", v as Department | "")}
        options={DEPARTMENTS.map((d) => ({ value: d, label: d }))}
      />
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <Select
          label="Category"
          value={values.category}
          placeholder="No category"
          onChange={(v) => set("category", v)}
          options={[...categories.map((c) => ({ value: c, label: c })), { value: NEW_CATEGORY, label: "Add new category" }]}
        />
        <Text form={form} name="subCategory" label="Sub-category" />
      </div>
      {values.category === NEW_CATEGORY ? <Text form={form} name="newCategory" label="New category" /> : null}
      <Text form={form} name="machine" label="Machine" />
      <ChipInput
        label="Compatible vehicles and machines"
        value={values.compatible}
        onChange={(v) => set("compatible", v)}
        hint="Press Enter after each one, like JCB 3DX."
      />
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <Text form={form} name="hsn" label="HSN code" mono inputMode="numeric" />
        <Select
          label="GST rate"
          value={values.gstRate}
          placeholder="Not set"
          onChange={(v) => set("gstRate", v)}
          options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))}
        />
      </div>
    </FormCard>
  );
}

export function StockCard({ form, mode }: { form: FormApi; mode: "add" | "edit" }): ReactElement {
  const { values, set } = form;
  return (
    <FormCard title="Stock" hint={mode === "edit" ? "Change the count by receiving, issuing or counting, not here." : undefined}>
      <div className="grid gap-4 min-[600px]:grid-cols-3">
        {mode === "add" ? <Text form={form} name="openingStock" label="Opening quantity" required inputMode="numeric" /> : null}
        <Select label="Unit" value={values.unit} onChange={(v) => set("unit", UNITS.find((u) => u === v) ?? "pcs")} options={UNITS.map((u) => ({ value: u, label: u }))} />
        <Text form={form} name="packSize" label="Pack size" inputMode="numeric" />
        <Text form={form} name="minStock" label="Reorder level" inputMode="numeric" />
        <Text form={form} name="maxStock" label="Most to keep" inputMode="numeric" />
      </div>
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <Text form={form} name="rack" label="Rack" mono />
        <Text form={form} name="bin" label="Bin" mono />
      </div>
      <div className="grid gap-4 min-[600px]:grid-cols-2">
        <Select
          label="How it is labelled"
          value={values.tracking}
          hint={values.tracking === "bulk" ? "One label for the whole box." : "A label on each piece."}
          onChange={(v) => set("tracking", v === "serial" ? "serial" : "bulk")}
          options={[
            { value: "bulk", label: "Small (one label for the box)" },
            { value: "serial", label: "Big (a label on each piece)" },
          ]}
        />
        <Select
          label="How important"
          value={values.criticality}
          placeholder="Not set"
          onChange={(v) => set("criticality", v === "Vital" || v === "Essential" || v === "Desirable" ? v : "")}
          options={["Vital", "Essential", "Desirable"].map((c) => ({ value: c, label: c }))}
        />
      </div>
      <Text form={form} name="lifeDays" label="Expected life (days)" inputMode="numeric" />
    </FormCard>
  );
}

export function SuppliersCard({ form, vendors }: { form: FormApi; vendors: { id: string; name: string }[] }): ReactElement {
  const { values, set } = form;
  return (
    <FormCard title="Supplier">
      <Select
        label="Preferred supplier"
        value={values.supplierId}
        placeholder="None yet"
        onChange={(v) => set("supplierId", v)}
        options={vendors.map((v) => ({ value: v.id, label: v.name }))}
      />
      <Text form={form} name="supplierPartNo" label="Supplier part number" mono />
      <div className={`grid gap-4 ${canSeeMoney() ? "min-[600px]:grid-cols-3" : "min-[600px]:grid-cols-2"}`}>
        {canSeeMoney() ? <Text form={form} name="price" label="Last cost (₹)" inputMode="decimal" /> : null}
        <Text form={form} name="leadDays" label="Lead time (days)" inputMode="numeric" />
        <Text form={form} name="moq" label="Smallest order" inputMode="numeric" />
      </div>
    </FormCard>
  );
}
