import type { ReactElement } from "react";
import type { Mechanic, Mode, ScanPart } from "../../lib/scan";
import { OTHER } from "../../lib/scan";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { Meter } from "../ui/Meter";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { Stepper } from "../ui/Stepper";
import { StockBadge, stockLevel } from "../ui/StockBadge";
import { TextField } from "../ui/TextField";
import { formatNumber } from "../../lib/format";

export type Lookup =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string; notFound: boolean }
  | { kind: "result"; part: ScanPart };

interface PartCardProps {
  lookup: Lookup;
  mode: Mode | null;
  qty: number;
  onQty: (qty: number) => void;
  mechanics: Mechanic[];
  who: string;
  onWho: (who: string) => void;
  otherName: string;
  onOtherName: (name: string) => void;
  saving: boolean;
  saveError: string | null;
  onConfirm: () => void;
}

const tone = { out: "danger", low: "warning", ok: "success" } as const;

function Loading(): ReactElement {
  return (
    <div aria-hidden="true">
      <Skeleton className="h-7 w-64 max-w-full" />
      <Skeleton className="mt-2 h-4 w-40" />
      <Skeleton className="mt-6 h-9 w-24" />
      <Skeleton className="mt-3 h-1.5 w-full" />
      <Skeleton className="mt-6 h-11 w-full" />
      <Skeleton className="mt-6 h-(--control-lg) w-full" />
    </div>
  );
}

export const whoName = (who: string, mechanics: Mechanic[], other: string): string =>
  who === OTHER ? other.trim() : (mechanics.find((m) => m.id === who)?.name ?? "");

export function confirmLabel(mode: Mode, qty: number, name: string): string {
  if (mode === "receive") return `Receive ${formatNumber(qty)}`;
  return name ? `Issue ${formatNumber(qty)} to ${name}` : `Issue ${formatNumber(qty)}`;
}

function blocker(mode: Mode | null, outOfStock: boolean): ReactElement | null {
  if (mode === null) {
    return (
      <div className="mt-6">
        <Alert bare tone="info" message="Ask the store to issue this part." />
      </div>
    );
  }
  if (!outOfStock) return null;
  return (
    <div className="mt-6">
      <Alert bare message="Out of stock. 0 on hand." />
    </div>
  );
}

function Result(props: PartCardProps & { part: ScanPart }): ReactElement {
  const {
    part,
    mode,
    qty,
    onQty,
    mechanics,
    who,
    onWho,
    otherName,
    onOtherName,
    saving,
    saveError,
    onConfirm,
  } = props;
  const reorderAt = part.reorderAt;
  const level = stockLevel(part.onHand, reorderAt ?? 0);
  const name = whoName(who, mechanics, otherName);
  const issuing = mode === "issue";
  const outOfStock = issuing && part.onHand <= 0;
  const ready = issuing ? name !== "" : true;
  const notice = blocker(mode, outOfStock);

  const form = (
    <div className="mt-6 grid gap-4">
      {issuing ? (
        <>
          <Select
            label="Issue to"
            value={who}
            onChange={onWho}
            placeholder="Choose a person"
            required
            options={[
              ...mechanics.map((m) => ({ value: m.id, label: m.name })),
              { value: OTHER, label: "Someone else" },
            ]}
          />
          {who === OTHER ? (
            <TextField
              label="Name"
              value={otherName}
              onChange={(e) => onOtherName(e.target.value)}
              autoComplete="off"
              maxLength={100}
            />
          ) : null}
        </>
      ) : null}
      <Stepper
        label="Quantity"
        value={qty}
        onChange={onQty}
        min={1}
        max={issuing ? part.onHand : undefined}
        maxHint={`Only ${formatNumber(part.onHand)} on hand.`}
      />
      {saveError ? <Alert bare message={saveError} /> : null}
      <Button size="lg" className="w-full" loading={saving} disabled={!ready} onClick={onConfirm}>
        {confirmLabel(mode ?? "receive", qty, name)}
      </Button>
      <p className="m-0 t-footnote text-(--text-secondary)">Press Ctrl+Enter or Cmd+Enter to confirm.</p>
    </div>
  );
  const action = notice ?? form;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 t-empty text-(--text-primary)">{part.name}</h2>
          <p className="m-0 mt-1 t-callout text-(--text-secondary)">
            <span className="t-mono">{part.sku}</span>
            {part.rack ? ` · Rack ${part.rack}` : ""}
          </p>
        </div>
        <StockBadge onHand={part.onHand} reorderAt={reorderAt ?? 0} />
      </div>

      <div className="mt-6 flex items-end justify-between gap-4">
        <div>
          <p className="m-0 t-subhead text-(--text-secondary)">On hand</p>
          <p className="m-0 t-numeral text-(--text-primary)">{formatNumber(part.onHand)}</p>
        </div>
        {reorderAt === null ? null : (
          <p className="m-0 t-subhead text-(--text-secondary)">Reorder at {formatNumber(reorderAt)}</p>
        )}
      </div>
      {reorderAt === null ? null : (
        <div className="mt-2">
          <Meter
            value={Math.min(part.onHand, reorderAt)}
            max={Math.max(reorderAt, 1)}
            label="Stock against the reorder level"
            tone={tone[level]}
          />
        </div>
      )}

      {action}
    </div>
  );
}

export function PartCard(props: PartCardProps): ReactElement {
  const { lookup } = props;
  let body: ReactElement;
  if (lookup.kind === "result") body = <Result {...props} part={lookup.part} />;
  else if (lookup.kind === "loading") body = <Loading />;
  else if (lookup.kind === "error")
    body = <Alert bare tone={lookup.notFound ? "warning" : "danger"} message={lookup.message} />;
  else
    body = (
      <EmptyState
        icon="scan"
        title="Scan a part to see it here"
        text="Its stock, rack and the quantity to issue or receive will appear here."
      />
    );
  return (
    <Card as="section" aria-labelledby="part-title" aria-busy={lookup.kind === "loading"} className="p-6">
      <h2 id="part-title" className="sr-only">
        Part
      </h2>
      {body}
    </Card>
  );
}
