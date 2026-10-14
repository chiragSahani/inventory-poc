import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import type { Role } from "../../lib/auth";
import type { Customer } from "../../lib/customers";
import type { Mode, Party, ScanPart } from "../../lib/scan";
import { NEW_CUSTOMER, approvalNote } from "../../lib/scan";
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
import type { ReorderState } from "../../lib/reorders";
import type { SaveError } from "../../lib/scanSave";

export type Lookup =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string; notFound: boolean; code: string }
  | { kind: "result"; part: ScanPart };

interface PartCardProps {
  /** Opened from a purchase order: the vendor comes from the order. */
  orderScoped: boolean;
  /** Who is scanning, which decides who approves it. */
  role: Role;
  lookup: Lookup;
  mode: Mode | null;
  qty: number;
  onQty: (qty: number) => void;
  party: Party;
  saving: boolean;
  saveError: SaveError | null;
  onConfirm: () => void;
  /** After an unknown or failed lookup: clear and refocus, or look the same code up again. */
  onTryAgain: (code: string, notFound: boolean) => void;
  /** Only people who can add parts get "Add as new part". */
  onAddPart: ((code: string) => void) | null;
  onSwitchToReceive: (() => void) | null;
  onReorder: () => void;
  reorder: ReorderState;
  /** A manager or the owner looking at the page: they approve what the store scans, they do not scan. */
  readOnly?: boolean;
  /** Phone layout: no card chrome and bigger controls. */
  sheet?: boolean;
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

export const customerName = (id: string, customers: Customer[], newName: string): string =>
  id === NEW_CUSTOMER ? newName.trim() : (customers.find((c) => c.id === id)?.name ?? "");

export function confirmLabel(mode: Mode, qty: number, name: string): string {
  if (mode === "receive") return `Receive ${formatNumber(qty)}`;
  return name ? `Issue ${formatNumber(qty)} to ${name}` : `Issue ${formatNumber(qty)}`;
}

// Out of stock replaces the confirm button with what can be done next, rather than a silent disabled one.
function blocker(
  mode: Mode | null,
  outOfStock: boolean,
  actions: { onSwitchToReceive: (() => void) | null; onReorder: () => void; reorder: ReorderState },
): ReactElement | null {
  if (mode === null) {
    return (
      <div className="mt-6">
        <Alert bare tone="info" message="Only the store scans stock in and out. Ask the store." />
      </div>
    );
  }
  if (!outOfStock) return null;
  const { reorder } = actions;
  const sent = reorder.kind === "sent";
  const message = sent
    ? `Out of stock. 0 on hand. The owner has been told: ${formatNumber(reorder.qty)} requested.`
    : "Out of stock. 0 on hand.";
  return (
    <div className="mt-6 grid gap-3">
      <Alert
        bare
        message={message}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon={sent ? "check" : undefined}
              loading={reorder.kind === "saving"}
              disabled={sent}
              onClick={actions.onReorder}
            >
              {sent ? "Reorder requested" : "Request reorder"}
            </Button>
            {actions.onSwitchToReceive ? (
              <Button variant="secondary" size="sm" onClick={actions.onSwitchToReceive}>
                Switch to Receive
              </Button>
            ) : null}
          </>
        }
      />
      {reorder.kind === "error" ? <Alert bare message={`Couldn't tell the owner. ${reorder.message}`} /> : null}
    </div>
  );
}

function CustomerPick({ party }: { party: Party }): ReactElement {
  return (
    <>
      <Select
        label="Customer"
        value={party.customerId}
        onChange={party.onCustomer}
        placeholder="Choose a customer"
        required
        options={[
          ...party.customers.map((c) => ({ value: c.id, label: c.name })),
          ...(party.canAddCustomer ? [{ value: NEW_CUSTOMER, label: "Add a new customer" }] : []),
        ]}
      />
      {party.customerId === NEW_CUSTOMER ? (
        <>
          <TextField label="Customer name" value={party.newName} onChange={(e) => party.onNewName(e.target.value)} autoComplete="off" maxLength={100} required />
          <TextField label="Phone" hint="Optional." value={party.newPhone} onChange={(e) => party.onNewPhone(e.target.value)} inputMode="tel" autoComplete="off" />
        </>
      ) : null}
    </>
  );
}

function VendorPick({ party, orderScoped }: { party: Party; orderScoped: boolean }): ReactElement | null {
  if (party.orderVendor) {
    return (
      <div>
        <p className="m-0 t-small-medium text-(--text-secondary)">From vendor</p>
        <p className="m-0 mt-1 t-body text-(--text-primary)">{party.orderVendor.name}</p>
      </div>
    );
  }
  // The order is still loading: its vendor will show here, so there is nothing to choose.
  if (orderScoped) return null;
  return (
    <Select
      label="From vendor"
      value={party.vendorId}
      onChange={party.onVendor}
      placeholder="Choose a vendor"
      required
      options={party.vendors.map((v) => ({ value: v.id, label: v.name }))}
    />
  );
}

function Result(props: PartCardProps & { part: ScanPart }): ReactElement {
  const {
    part,
    mode,
    qty,
    onQty,
    party,
    saving,
    saveError,
    onConfirm,
  } = props;
  const reorderAt = part.reorderAt;
  const level = stockLevel(part.onHand, reorderAt ?? 0);
  const name = customerName(party.customerId, party.customers, party.newName);
  const issuing = mode === "issue";
  const small = part.tracking !== "serial";
  const outOfStock = issuing && part.onHand <= 0;
  const fromOrder = party.orderVendor !== null || props.orderScoped;
  const ready = issuing ? name !== "" : fromOrder || party.vendorId !== "";
  const notice = blocker(mode, outOfStock, { onSwitchToReceive: props.onSwitchToReceive, onReorder: props.onReorder, reorder: props.reorder });

  const form = (
    <div className="mt-6 grid gap-4">
      {issuing ? <CustomerPick party={party} /> : <VendorPick party={party} orderScoped={props.orderScoped} />}
      <Stepper
        label="Quantity"
        autoFocus={small}
        hint={small ? "Small part: count how many you are taking and enter it." : undefined}
        value={qty}
        onChange={onQty}
        min={1}
        max={issuing ? part.onHand : undefined}
        maxHint={`Only ${formatNumber(part.onHand)} on hand.`}
        size={props.sheet ? "lg" : "md"}
      />
      {saveError ? <Alert bare message={saveError.message} onRetry={saveError.retry ? onConfirm : undefined} /> : null}
      <Button size="lg" className="w-full" loading={saving} disabled={!ready || qty < 1} onClick={onConfirm}>
        {confirmLabel(mode ?? "receive", qty, name)}
      </Button>
      <p className="m-0 t-caption text-(--text-secondary)">
        {approvalNote(props.role, issuing)}{" "}
        Press Ctrl+Enter or Cmd+Enter to confirm.
      </p>
    </div>
  );
  const watching = props.readOnly && mode !== null ? (
    <div className="mt-6">
      <Alert
        bare
        tone="info"
        message="The store scans stock in and out. You approve it on the Requests page, and the stock moves once you do."
        actions={
          <Link to="/requests" className="t-callout font-semibold text-(--text-brand)">
            Open requests
          </Link>
        }
      />
    </div>
  ) : null;
  const action = watching ?? notice ?? form;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 t-h2 text-(--text-primary)">{part.name}</h2>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">
            <span className="t-mono">{part.sku}</span>
            {part.rack ? ` · Rack ${part.rack}` : ""}
          </p>
        </div>
        <StockBadge onHand={part.onHand} reorderAt={reorderAt ?? 0} />
      </div>

      <div className="mt-6 flex items-end justify-between gap-4">
        <div>
          <p className="m-0 t-small-medium text-(--text-secondary)">On hand</p>
          <p className="m-0 t-display text-(--text-primary)">{formatNumber(part.onHand)}</p>
        </div>
        {reorderAt === null ? null : (
          <p className="m-0 t-small-medium text-(--text-secondary)">Reorder at {formatNumber(reorderAt)}</p>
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

function LookupProblem(
  props: PartCardProps & { lookup: Extract<Lookup, { kind: "error" }> },
): ReactElement {
  const { lookup, onTryAgain, onAddPart } = props;
  return (
    <Alert
      bare
      tone={lookup.notFound ? "warning" : "danger"}
      message={lookup.message}
      actions={
        <>
          {lookup.notFound && onAddPart ? (
            <Button variant="secondary" size="sm" onClick={() => onAddPart(lookup.code)}>
              Add as new part
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={() => onTryAgain(lookup.code, lookup.notFound)}>
            Try again
          </Button>
        </>
      }
    />
  );
}

export function PartCard(props: PartCardProps): ReactElement {
  const { lookup } = props;
  let body: ReactElement;
  if (lookup.kind === "result") body = <Result {...props} part={lookup.part} />;
  else if (lookup.kind === "loading") body = <Loading />;
  else if (lookup.kind === "error") body = <LookupProblem {...props} lookup={lookup} />;
  else
    body = (
      <EmptyState
        icon="scan"
        title="Scan a part to see it here"
        text="Its stock, rack and the quantity to issue or receive will appear here."
      />
    );
  const heading = (
    <h2 id="part-title" className="sr-only">
      Part
    </h2>
  );
  if (props.sheet) {
    return (
      <section aria-labelledby="part-title" aria-busy={lookup.kind === "loading"}>
        {heading}
        {body}
      </section>
    );
  }
  return (
    <Card as="section" aria-labelledby="part-title" aria-busy={lookup.kind === "loading"} className="p-6">
      {heading}
      {body}
    </Card>
  );
}
