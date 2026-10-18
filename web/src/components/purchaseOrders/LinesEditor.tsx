import type { ReactElement } from "react";
import { canSeeMoney } from "../../lib/auth";
import { GST_RATES } from "../../lib/partEditor";
import type { LineValues, PoErrors } from "../../lib/poEditor";
import type { PartOption } from "../../lib/purchaseOrders";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { Select } from "../ui/Select";
import { TextField } from "../ui/TextField";

interface Props {
  lines: LineValues[];
  parts: PartOption[];
  errors: PoErrors;
  onChange: (lines: LineValues[]) => void;
  onAdd: () => void;
}

export function LinesEditor({ lines, parts, errors, onChange, onAdd }: Props): ReactElement {
  const money = canSeeMoney();
  const set = (key: string, patch: Partial<LineValues>): void => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  return (
    <div className="grid gap-4">
      <ul className="m-0 grid list-none gap-4 p-0">
        {lines.map((l, i) => {
          const e = errors.line[l.key] ?? {};
          return (
            <li key={l.key} className={`grid gap-3 rounded-(--radius-lg) border border-(--border-subtle) p-4 ${money ? "min-[900px]:grid-cols-[minmax(0,2fr)_6rem_8rem_7rem_auto]" : "min-[900px]:grid-cols-[minmax(0,2fr)_6rem_auto]"} min-[900px]:items-start`}>
              <Select
                label={`Part ${i + 1}`}
                value={l.sku}
                placeholder="Pick a part"
                error={e.sku}
                options={parts.map((p) => ({ value: p.id, label: p.partNo ? `${p.name} (${p.partNo})` : p.name }))}
                onChange={(sku) => set(l.key, { sku })}
              />
              <TextField label="Quantity" value={l.qty} error={e.qty} inputMode="numeric" onChange={(ev) => set(l.key, { qty: ev.target.value })} autoComplete="off" />
              {money ? (
                <>
                  <TextField label="Rate (₹)" value={l.rate} error={e.rate} inputMode="decimal" onChange={(ev) => set(l.key, { rate: ev.target.value })} autoComplete="off" />
                  <Select label="GST" value={l.gstRate} placeholder="None" options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))} onChange={(gstRate) => set(l.key, { gstRate })} />
                </>
              ) : null}
              <div className="min-[900px]:mt-6">
                <IconButton label={`Remove part ${i + 1}`} icon="trash" onClick={() => onChange(lines.filter((x) => x.key !== l.key))} />
              </div>
            </li>
          );
        })}
      </ul>
      {errors.lines ? <p className="m-0 t-caption text-(--danger-fg)">{errors.lines}</p> : null}
      <div>
        <Button variant="secondary" icon="plus" onClick={onAdd}>
          Add a part
        </Button>
      </div>
    </div>
  );
}
