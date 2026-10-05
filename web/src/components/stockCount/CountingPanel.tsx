import { useRef, useState, type FormEvent, type ReactElement } from "react";
import { useHasCamera } from "../../hooks/useHasCamera";
import { variancePhrase, type CountLine } from "../../lib/stockCounts";
import { CameraView } from "../scan/CameraView";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Stepper } from "../ui/Stepper";
import { TextField } from "../ui/TextField";

interface Props {
  lines: CountLine[];
  selected: CountLine | null;
  bin: string | null;
  waiting: Set<string>;
  error: string | null;
  saving: boolean;
  onScan: (code: string) => "part" | "bin" | "unknown";
  onClearBin: () => void;
  onSave: (counted: number) => Promise<void>;
  /** What the last save showed, so the expected number is revealed only after counting. */
  revealed: CountLine | null;
}

export function CountingPanel({ selected, bin, waiting, error, saving, onScan, onClearBin, onSave, revealed }: Props): ReactElement {
  const field = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const [camera, setCamera] = useState(false);
  const hasCamera = useHasCamera();

  const find = (value: string): void => {
    const kind = onScan(value);
    setNote({ unknown: `${value} isn't in this count.`, bin: `Showing parts in ${value}.`, part: null }[kind]);
    if (kind !== "unknown") setCamera(false);
  };
  const scan = (e: FormEvent): void => {
    e.preventDefault();
    const value = code.trim();
    if (!value) return;
    setCode("");
    find(value);
    field.current?.focus();
  };

  return (
    <Card as="section" aria-labelledby="counting-title" className="p-5">
      <h2 id="counting-title" className="m-0 t-panel">
        Count a part
      </h2>
      <form onSubmit={scan} className="mt-3 flex items-end gap-2">
        <TextField ref={field} className="flex-1" label="Scan a bin label or a part code" value={code} onChange={(e) => setCode(e.target.value)} mono size="lg" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <Button type="submit" size="lg" variant="secondary">
          Find
        </Button>
      </form>
      {hasCamera && !camera ? (
        <Button variant="secondary" icon="scan" className="mt-3 w-full" onClick={() => setCamera(true)}>
          Scan with the camera
        </Button>
      ) : null}
      {camera ? <CameraView onCode={find} onStop={() => setCamera(false)} /> : null}
      {bin ? (
        <p className="m-0 mt-2 flex items-center gap-2 t-callout">
          <Badge tone="info">{`Bin ${bin}`}</Badge>
          <Button variant="tertiary" size="sm" onClick={onClearBin}>
            Show all parts
          </Button>
        </p>
      ) : null}
      <p aria-live="polite" className="m-0 mt-2 min-h-5 t-footnote text-(--text-secondary)">
        {note}
      </p>
      {error ? <Alert bare message={error} /> : null}

      {selected ? (
        <Entry key={`${selected.sku}:${selected.counted}`} selected={selected} saving={saving} waiting={waiting.has(selected.sku)} onSave={onSave} />
      ) : (
        <p className="m-0 mt-4 t-callout text-(--text-secondary)">Scan a part, or pick one from the list below.</p>
      )}

      {revealed?.expected !== undefined ? (
        <p role="status" className={`m-0 mt-4 rounded-(--radius-md) px-4 py-3 t-callout ${revealed.variance === 0 ? "bg-(--success-bg) text-(--success-fg)" : "bg-(--warning-bg) text-(--warning-fg)"}`}>
          {`${revealed.name}: counted ${revealed.counted}, the system had ${revealed.expected}. ${variancePhrase(revealed.variance ?? 0)}.`}
        </p>
      ) : null}
    </Card>
  );
}

// Keyed by part and by what was counted, so picking another part starts its stepper fresh.
function Entry({ selected, saving, waiting, onSave }: { selected: CountLine; saving: boolean; waiting: boolean; onSave: (n: number) => Promise<void> }): ReactElement {
  const [qty, setQty] = useState(selected.counted ?? 0);
  return (
    <div className="mt-4 grid gap-4 rounded-(--radius-lg) bg-(--bg-sunken) p-4">
      <div>
        <p className="m-0 t-headline text-(--text-primary)">{selected.name}</p>
        <p className="m-0 mt-0.5 t-footnote text-(--text-secondary) t-mono">{[selected.sku, selected.rack, selected.bin].filter(Boolean).join(" · ")}</p>
      </div>
      <Stepper label="How many are there?" size="lg" min={0} max={1_000_000} value={qty} onChange={setQty} hint="Count what you can see, not what you think should be there." />
      <Button size="lg" loading={saving} className="w-full" onClick={() => void onSave(qty)}>
        {selected.counted === null ? "Save count" : "Save recount"}
      </Button>
      {waiting ? <Badge tone="warning" icon="alert">Waiting to sync</Badge> : null}
    </div>
  );
}
