import { useRef, useState, type FormEvent, type ReactElement } from "react";
import type { InvoiceDetail, InvoiceLine, PartOption } from "../../lib/invoices";
import { formatDate } from "../../lib/format";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";

interface Draft {
  key: number;
  description: string;
  partId: string;
  qty: string;
  rate: string;
}

type LineErrors = Partial<Record<"description" | "partId" | "qty" | "rate", string>>;

let nextKey = 0;
const toDraft = (l?: InvoiceLine): Draft => ({
  key: (nextKey += 1),
  description: l?.description ?? "",
  partId: l?.partId ?? "",
  qty: l ? String(l.qty) : "",
  rate: l?.rate == null ? "" : String(l.rate),
});

function check(d: Draft, needsPart: boolean): LineErrors {
  const e: LineErrors = {};
  if (!d.description.trim()) e.description = "Describe the line, as on the invoice.";
  if (needsPart && !d.partId) e.partId = "Pick the part this line is for.";
  const qty = Number(d.qty);
  if (!Number.isInteger(qty) || qty < 1) e.qty = "Enter a whole number, 1 or more.";
  const rate = Number(d.rate);
  if (d.rate.trim() && (!(rate > 0) || Number(rate.toFixed(2)) !== rate))
    e.rate = "Enter the rate in rupees, like 250 or 249.50.";
  return e;
}

const toLine = (d: Draft): InvoiceLine => ({
  description: d.description.trim(),
  partId: d.partId || null,
  qty: Number(d.qty),
  rate: d.rate.trim() ? Number(d.rate) : null,
});

interface LinesEditorProps {
  invoice: InvoiceDetail;
  parts: PartOption[];
  saving: boolean;
  error: string | null;
  onSave: (body: { lines: InvoiceLine[]; replaces?: string }) => void;
}

export function LinesEditor({ invoice, parts, saving, error, onSave }: LinesEditorProps): ReactElement {
  const form = useRef<HTMLFormElement>(null);
  const tax = invoice.type === "tax";
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    invoice.lines.length ? invoice.lines.map(toDraft) : [toDraft()],
  );
  const [errors, setErrors] = useState<LineErrors[]>([]);
  const [replaces, setReplaces] = useState("");
  const options = parts.map((p) => ({ value: p.id, label: p.partNo ? `${p.name} (${p.partNo})` : p.name }));

  const edit = (key: number, field: keyof Omit<Draft, "key">, value: string): void =>
    setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, [field]: value } : d)));

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const found = drafts.map((d) => check(d, tax));
    setErrors(found);
    if (found.some((f) => Object.keys(f).length > 0)) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    onSave({ lines: drafts.map(toLine), replaces: replaces || undefined });
  };

  const n = drafts.length;
  const action = tax ? `Add ${n} ${n === 1 ? "item" : "items"} to stock` : "Save as proforma";
  const invalid = errors.some((f) => Object.keys(f).length > 0);

  return (
    <form ref={form} noValidate onSubmit={submit} className="grid gap-5 px-5 pt-2 pb-5">
      {invalid ? <Alert bare message="Some lines need fixing. They are marked below." /> : null}
      {error ? <Alert bare message={error} /> : null}
      {drafts.map((d, i) => (
        <fieldset
          key={d.key}
          className="m-0 grid gap-4 rounded-(--radius-lg) border border-(--border-subtle) p-4"
        >
          <legend className="px-1 t-subhead font-semibold text-(--text-primary)">Line {i + 1}</legend>
          <TextField
            label="Description"
            value={d.description}
            error={errors[i]?.description}
            onChange={(e) => edit(d.key, "description", e.target.value)}
          />
          <Select
            label="Part"
            value={d.partId}
            placeholder={tax ? "Pick a part" : "No part yet"}
            options={options}
            error={errors[i]?.partId}
            onChange={(v) => edit(d.key, "partId", v)}
          />
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Qty"
              inputMode="numeric"
              value={d.qty}
              error={errors[i]?.qty}
              onChange={(e) => edit(d.key, "qty", e.target.value)}
            />
            <TextField
              label="Rate (₹)"
              inputMode="decimal"
              value={d.rate}
              error={errors[i]?.rate}
              onChange={(e) => edit(d.key, "rate", e.target.value)}
            />
          </div>
          {n > 1 ? (
            <Button
              variant="tertiary"
              size="sm"
              icon="trash"
              className="justify-self-start"
              aria-label={`Remove line ${i + 1}`}
              onClick={() => setDrafts((prev) => prev.filter((x) => x.key !== d.key))}
            >
              Remove line
            </Button>
          ) : null}
        </fieldset>
      ))}
      <Button
        variant="tertiary"
        icon="plus"
        className="justify-self-start"
        onClick={() => setDrafts((prev) => [...prev, toDraft()])}
      >
        Add line
      </Button>
      {tax && invoice.proformas.length > 0 ? (
        <Select
          label="Replaces proforma"
          hint="The proforma is marked as replaced by this tax invoice."
          value={replaces}
          placeholder="None"
          options={invoice.proformas.map((p) => ({
            value: p.id,
            label: `${p.number} · ${formatDate(p.receivedAt)}`,
          }))}
          onChange={setReplaces}
        />
      ) : null}
      <Button type="submit" loading={saving} className="w-full">
        {action}
      </Button>
    </form>
  );
}
