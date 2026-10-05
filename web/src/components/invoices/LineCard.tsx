import type { ReactElement } from "react";
import { formatRupees } from "../../lib/format";
import { draftAmounts, type LineDraft, type LineErrors } from "../../lib/invoiceEditor";
import type { InvoiceFlag } from "../../lib/invoices";
import { GST_RATES } from "../../lib/partEditor";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";

interface Props {
  draft: LineDraft;
  index: number;
  tax: boolean;
  options: { value: string; label: string }[];
  errors: LineErrors;
  flags: InvoiceFlag[];
  canRemove: boolean;
  onEdit: (field: keyof Omit<LineDraft, "key" | "suggestion" | "confidence">, value: string) => void;
  /** The person picked a part themselves. */
  onPick: (partId: string) => void;
  onAcceptGuess: () => void;
  onDescriptionBlur: () => void;
  onRemove: () => void;
}

function Match({ draft, index, onAcceptGuess }: Pick<Props, "draft" | "index" | "onAcceptGuess">): ReactElement | null {
  if (draft.partId && draft.confidence !== null)
    return <Badge tone={draft.confidence >= 80 ? "success" : "warning"} icon="check">{`Matched ${draft.confidence}%`}</Badge>;
  if (draft.partId) return <Badge tone="neutral">Matched by you</Badge>;
  if (!draft.suggestion) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-(--radius-md) bg-(--info-bg) px-3 py-2 t-callout text-(--info-fg)">
      <span>{`Looks like ${draft.suggestion.name} · ${draft.suggestion.confidence}% sure`}</span>
      <Button variant="tertiary" size="sm" aria-label={`Use ${draft.suggestion.name} for line ${index + 1}`} onClick={onAcceptGuess}>
        Use it
      </Button>
    </div>
  );
}

export function LineCard(p: Props): ReactElement {
  const { draft: d, index: i, errors } = p;
  const a = draftAmounts(d);
  return (
    <fieldset className="m-0 grid gap-4 rounded-(--radius-lg) border border-(--border-subtle) p-4">
      <legend className="px-1 t-subhead font-semibold text-(--text-primary)">Line {i + 1}</legend>
      <TextField label="Description" value={d.description} error={errors.description} onChange={(e) => p.onEdit("description", e.target.value)} onBlur={p.onDescriptionBlur} />
      <Select label="Part" value={d.partId} placeholder={p.tax ? "Pick a part" : "No part yet"} options={p.options} error={errors.partId} onChange={p.onPick} />
      <Match draft={d} index={i} onAcceptGuess={p.onAcceptGuess} />
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Qty" inputMode="numeric" value={d.qty} error={errors.qty} onChange={(e) => p.onEdit("qty", e.target.value)} />
        <TextField label="Rate (₹)" inputMode="decimal" value={d.rate} error={errors.rate} onChange={(e) => p.onEdit("rate", e.target.value)} />
        <TextField label="HSN code" inputMode="numeric" mono value={d.hsn} error={errors.hsn} onChange={(e) => p.onEdit("hsn", e.target.value)} />
        <Select label="GST" value={d.gstRate} placeholder="None" options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))} onChange={(v) => p.onEdit("gstRate", v)} />
      </div>
      <dl className="m-0 grid grid-cols-3 gap-3 rounded-(--radius-md) bg-(--bg-sunken) p-3">
        {(
          [
            ["Taxable value", a.taxable],
            ["GST amount", a.gst],
            ["Total", a.total],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt className="t-footnote text-(--text-secondary)">{k}</dt>
            <dd className="tabular m-0 t-callout font-semibold">{formatRupees(v)}</dd>
          </div>
        ))}
      </dl>
      {p.flags.map((f) => (
        <p key={f.message} className="m-0 flex items-start gap-2 t-callout text-(--warning-fg)">
          <Badge tone="warning" icon="alert">
            Check
          </Badge>
          <span>{f.message}</span>
        </p>
      ))}
      {p.canRemove ? (
        <Button variant="tertiary" size="sm" icon="trash" className="justify-self-start" aria-label={`Remove line ${i + 1}`} onClick={p.onRemove}>
          Remove line
        </Button>
      ) : null}
    </fieldset>
  );
}
