import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { canSeeMoney } from "../../lib/auth";
import { formatDate, formatRupees } from "../../lib/format";
import { checkable, checkLine, isCheckable, newLineDraft, sumDrafts, toInvoiceLine, type LineDraft, type LineErrors } from "../../lib/invoiceEditor";
import { checkInvoice, suggestParts, type InvoiceDetail, type InvoiceFlag, type InvoiceLine, type PartOption } from "../../lib/invoices";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { LineCard } from "./LineCard";

interface LinesEditorProps {
  invoice: InvoiceDetail;
  parts: PartOption[];
  saving: boolean;
  error: string | null;
  onSave: (body: { lines: InvoiceLine[]; replaces?: string; poIds?: string[] }) => void;
}

const CHECK_DELAY_MS = 500;
const NO_FLAGS: InvoiceFlag[] = [];

export function LinesEditor({ invoice, parts, saving, error, onSave }: LinesEditorProps): ReactElement {
  const form = useRef<HTMLFormElement>(null);
  const tax = invoice.type === "tax";
  const [drafts, setDrafts] = useState<LineDraft[]>(() => (invoice.lines.length ? invoice.lines.map(newLineDraft) : [newLineDraft()]));
  const [errors, setErrors] = useState<LineErrors[]>([]);
  const [replaces, setReplaces] = useState("");
  const [poIds, setPoIds] = useState<string[]>(invoice.poIds);
  const options = parts.map((p) => ({ value: p.id, label: p.partNo ? `${p.name} (${p.partNo})` : p.name }));

  // Mismatches are looked up as the lines change, after a short pause in typing.
  const lines = useDebouncedValue(checkable(drafts), CHECK_DELAY_MS);
  const flagsQuery = useQuery({
    queryKey: ["invoices", "check", invoice.id, lines, poIds],
    queryFn: () => checkInvoice(invoice.id, { lines, poIds }),
    placeholderData: keepPreviousData,
  });
  const flags = flagsQuery.data?.flags ?? invoice.flags ?? NO_FLAGS;
  const lineFlags = (i: number): InvoiceFlag[] => {
    // A flag's line number counts only the lines that were sent to be checked.
    if (!drafts[i] || !isCheckable(drafts[i])) return [];
    const at = drafts.slice(0, i + 1).filter(isCheckable).length - 1;
    return flags.filter((f) => f.line === at);
  };
  const wholeFlags = flags.filter((f) => f.line === undefined);

  const edit = (key: number, patch: Partial<LineDraft>): void => setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  const guess = async (d: LineDraft): Promise<void> => {
    if (d.partId || !d.description.trim() || d.suggestion) return;
    const [s] = await suggestParts([d.description.trim()]).catch(() => [null]);
    if (s) edit(d.key, { suggestion: s });
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const found = drafts.map((d) => checkLine(d, tax));
    setErrors(found);
    if (found.some((f) => Object.keys(f).length > 0)) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    onSave({ lines: drafts.map(toInvoiceLine), replaces: replaces || undefined, ...(poIds.length > 0 ? { poIds } : {}) });
  };

  const n = drafts.length;
  const totals = sumDrafts(drafts);
  const money = canSeeMoney();
  const action = tax ? `Add ${n} ${n === 1 ? "item" : "items"} to stock` : "Save as proforma";
  const invalid = errors.some((f) => Object.keys(f).length > 0);

  return (
    <form ref={form} noValidate onSubmit={submit} className="grid gap-5 px-5 pt-2 pb-5">
      {invalid ? <Alert bare message="Some lines need fixing. They are marked below." /> : null}
      {error ? <Alert bare message={error} /> : null}
      {wholeFlags.map((f) => (
        <Alert key={f.message} bare tone="warning" message={f.message} />
      ))}
      {invoice.orders.length > 0 ? (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="t-small-medium text-(--text-secondary)">Purchase orders</legend>
          <p className="m-0 mt-0.5 t-caption text-(--text-secondary)">
            {tax ? "Tick every order this invoice covers. Stock already scanned in for them is confirmed, not added twice." : "The quote is linked to the orders you tick. It never changes stock."}
          </p>
          {invoice.orders.map((o) => (
            <label key={o.id} className="flex min-h-(--control-md) cursor-pointer items-center gap-3 t-body">
              <input
                type="checkbox"
                checked={poIds.includes(o.id)}
                onChange={(e) => setPoIds((prev) => (e.target.checked ? [...prev, o.id] : prev.filter((x) => x !== o.id)))}
                className="size-5 cursor-pointer accent-(--action-primary)"
              />
              {`${o.id}${o.expectedOn ? ` · due ${formatDate(o.expectedOn)}` : ""}${money && o.total && o.total > 0 ? ` · ${formatRupees(o.total)}` : ""}`}
            </label>
          ))}
        </fieldset>
      ) : null}
      {drafts.map((d, i) => (
        <LineCard
          key={d.key}
          draft={d}
          index={i}
          tax={tax}
          options={options}
          errors={errors[i] ?? {}}
          flags={lineFlags(i)}
          canRemove={n > 1}
          onEdit={(field, value) => edit(d.key, { [field]: value })}
          onPick={(partId) => edit(d.key, { partId, confidence: null })}
          onAcceptGuess={() => d.suggestion && edit(d.key, { partId: d.suggestion.partId, confidence: d.suggestion.confidence })}
          onDescriptionBlur={() => void guess(d)}
          onRemove={() => setDrafts((prev) => prev.filter((x) => x.key !== d.key))}
        />
      ))}
      <Button variant="tertiary" icon="plus" className="justify-self-start" onClick={() => setDrafts((prev) => [...prev, newLineDraft()])}>
        Add line
      </Button>
      {tax && invoice.proformas.length > 0 ? (
        <Select
          label="Replaces proforma"
          hint="The proforma is marked as replaced by this tax invoice."
          value={replaces}
          placeholder="None"
          options={invoice.proformas.map((p) => ({ value: p.id, label: `${p.number} · ${formatDate(p.receivedAt)}` }))}
          onChange={setReplaces}
        />
      ) : null}
      {money ? (
      <dl className="m-0 grid gap-1 border-t border-(--border-subtle) pt-4">
        {(
          [
            ["Taxable value", totals.taxable],
            ["GST", totals.gst],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex justify-between t-body">
            <dt className="text-(--text-secondary)">{k}</dt>
            <dd className="tabular m-0">{formatRupees(v)}</dd>
          </div>
        ))}
        <div className="flex justify-between t-h3">
          <dt>Invoice total</dt>
          <dd className="tabular m-0">{formatRupees(totals.total)}</dd>
        </div>
      </dl>
      ) : null}
      <Button type="submit" loading={saving} className="w-full">
        {action}
      </Button>
    </form>
  );
}
