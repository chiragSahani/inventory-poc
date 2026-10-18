import type { ReactElement } from "react";
import { formatNumber, isOlderThanADay, whenOf } from "../../lib/format";
import { availability, isReceive, partLabel, partyName, type RequestRow, type Sort, type Tab } from "../../lib/requests";
import { UNDO_WINDOW_MS } from "../../lib/scan";
import type { LocalStatus } from "../../hooks/useDecisions";
import { Avatar } from "../ui/Avatar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Checkbox";
import type { Column } from "../ui/DataTable";
import { Icon } from "../ui/Icon";

export interface RowContext {
  tab: Tab;
  now: number;
  myRole: "admin" | "manager";
  myId: string;
  local: Record<string, LocalStatus>;
  selected: Set<string>;
  allSelected: boolean;
  someSelected: boolean;
  requestedReorder: Set<string>;
  onToggle: (id: string, on: boolean) => void;
  onToggleAll: (on: boolean) => void;
  onApprove: (row: RequestRow) => void;
  onDecline: (row: RequestRow) => void;
  onReorder: (row: RequestRow) => void;
  onUndo: (row: RequestRow) => void;
}

const SORT_OF: Record<Sort, { id: string; dir: "ascending" | "descending" }> = {
  oldest: { id: "requested", dir: "ascending" },
  newest: { id: "requested", dir: "descending" },
  mechanic: { id: "mechanic", dir: "ascending" },
  part: { id: "part", dir: "ascending" },
};

const sortOn = (sort: Sort, id: string): "ascending" | "descending" | undefined =>
  SORT_OF[sort].id === id ? SORT_OF[sort].dir : undefined;

function StockCell({ row }: { row: RequestRow }): ReactElement {
  if (row.kind === "receive") {
    return <span className="whitespace-nowrap t-body text-(--text-secondary)">{`${formatNumber(row.onHand)} on hand, +${formatNumber(row.qty)} when approved`}</span>;
  }
  const level = availability(row.onHand, row.qty);
  if (level === "enough") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap t-body text-(--text-secondary)">
        <Icon name="check" size={16} className="text-(--success-fg)" />
        {formatNumber(row.onHand)} on hand
      </span>
    );
  }
  if (level === "partial") {
    return (
      <Badge tone="warning" icon="alert">
        Only {formatNumber(row.onHand)} on hand
      </Badge>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <Badge tone="danger" icon="alert">
        Out of stock
      </Badge>
      {row.onOrder ? <Badge tone="info">On order</Badge> : null}
    </span>
  );
}

function PendingActions({ row, ctx }: { row: RequestRow; ctx: RowContext }): ReactElement {
  const local = ctx.local[row.id];
  const label = partLabel(row);
  if (local === "approved") return <Badge tone="success" icon="check">Approved</Badge>;
  if (local === "declined") return <Badge tone="danger" icon="alert">Declined</Badge>;
  if (local === "waiting" || row.approvedBy.includes(ctx.myRole)) {
    return <Badge tone="info" icon="check">Awaiting second approval</Badge>;
  }
  // Only the owner decides a manager's request, and nobody decides their own.
  if ((row.requestedByRole === "manager" && ctx.myRole !== "admin") || row.requestedById === ctx.myId) {
    return <Badge tone="info">Waiting for the owner</Badge>;
  }
  // A delivery has nothing to check against stock: it only adds.
  const level = row.kind === "receive" ? "enough" : availability(row.onHand, row.qty);
  const requested = ctx.requestedReorder.has(row.sku);
  return (
    <div className="flex justify-end gap-2 whitespace-nowrap">
      <Button variant="secondary" size="sm" aria-label={`Decline ${label}`} onClick={() => ctx.onDecline(row)}>
        Decline
      </Button>
      {level === "none" ? (
        <Button
          variant="secondary"
          size="sm"
          icon={requested || row.onOrder ? "check" : "plus"}
          disabled={requested || row.onOrder}
          aria-label={`Reorder ${row.partName}`}
          onClick={() => ctx.onReorder(row)}
        >
          {requested ? "Requested" : "Reorder"}
        </Button>
      ) : (
        <Button
          size="sm"
          icon="check"
          disabled={level === "partial"}
          aria-label={`Approve ${label}`}
          onClick={() => ctx.onApprove(row)}
        >
          Approve
        </Button>
      )}
    </div>
  );
}

const partCell = (row: RequestRow): ReactElement => (
  <div className="min-w-48">
    <p className="m-0 t-body-medium text-(--text-primary)">{row.partName}</p>
    <p className="m-0 t-small-medium text-(--text-secondary)">
      <span className="t-mono">{row.sku}</span>
    </p>
    <p className="m-0 mt-1 flex flex-wrap items-center gap-1">
      <Badge tone={row.kind === "receive" ? "info" : "neutral"}>{row.kind === "receive" ? "Stock in" : "Stock out"}</Badge>
      {row.ref ? <span className="t-footnote text-(--text-secondary)">{`Order ${row.ref}`}</span> : null}
    </p>
  </div>
);

const partyCell = (row: RequestRow): ReactElement => {
  const name = partyName(row);
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {name ? <Avatar name={name} /> : null}
      <span>
        <span className="block t-footnote text-(--text-secondary)">{isReceive(row) ? "Vendor" : "Department"}</span>
        <span className="block t-body text-(--text-primary)">{name || "—"}</span>
      </span>
    </span>
  );
};

const qtyCell = (row: RequestRow): ReactElement => (
  <span className="t-h3 font-semibold tabular text-(--text-primary)">
    <span aria-hidden="true">×{formatNumber(row.qty)}</span>
    <span className="sr-only">quantity {formatNumber(row.qty)}</span>
  </span>
);

const STATUS_BADGE: Record<RequestRow["status"], ReactElement> = {
  pending: <Badge tone="info">Pending</Badge>,
  approved: (
    <Badge tone="success" icon="check">
      Approved
    </Badge>
  ),
  declined: (
    <Badge tone="danger" icon="alert">
      Declined
    </Badge>
  ),
};

function HandledActions({ row, ctx }: { row: RequestRow; ctx: RowContext }): ReactElement | null {
  const fresh = row.handledAt !== undefined && ctx.now - Date.parse(row.handledAt) < UNDO_WINDOW_MS;
  if (row.status !== "approved" || row.handledById !== ctx.myId || !fresh) return null;
  return (
    <Button variant="secondary" size="sm" icon="undo" aria-label={`Undo ${partLabel(row)}`} onClick={() => ctx.onUndo(row)}>
      Undo
    </Button>
  );
}

export function columnsFor(ctx: RowContext, sort: Sort): Column<RequestRow>[] {
  const pending = ctx.tab === "pending";
  const base: Column<RequestRow>[] = [
    { id: "part", header: "Part", rowHeader: true, sort: sortOn(sort, "part"), cell: partCell },
    { id: "mechanic", header: "Department or vendor", sort: sortOn(sort, "mechanic"), cell: partyCell },
    { id: "qty", header: "Qty", align: "right", cell: qtyCell },
  ];
  const requested: Column<RequestRow> = {
    id: "requested",
    header: "Requested",
    sort: sortOn(sort, "requested"),
    cell: (row) => {
      const stale = pending && isOlderThanADay(row.createdAt, new Date(ctx.now));
      return (
        <span className={`whitespace-nowrap t-body ${stale ? "font-medium text-(--warning-fg)" : "text-(--text-secondary)"}`}>
          {whenOf(row.createdAt, new Date(ctx.now))}
        </span>
      );
    },
  };

  if (pending) {
    return [
      {
        id: "select",
        srHeader: "Select",
        header: null,
        cell: (row) => (
          <Checkbox
            checked={ctx.selected.has(row.id)}
            label={`Select ${partLabel(row)}`}
            onChange={(on) => ctx.onToggle(row.id, on)}
          />
        ),
      },
      ...base,
      { id: "stock", header: "Stock", cell: (row) => <StockCell row={row} /> },
      requested,
      { id: "actions", srHeader: "Actions", header: null, align: "right", cell: (row) => <PendingActions row={row} ctx={ctx} /> },
    ];
  }

  const handled: Column<RequestRow>[] = [
    { id: "by", header: "Handled by", cell: (row) => <span className="whitespace-nowrap t-body text-(--text-primary)">{row.handledBy ?? "—"}</span> },
    {
      id: "when",
      header: "When",
      cell: (row) => (
        <span className="whitespace-nowrap t-body text-(--text-secondary)">
          {row.handledAt ? whenOf(row.handledAt, new Date(ctx.now)) : "—"}
        </span>
      ),
    },
  ];
  const reason: Column<RequestRow> = {
    id: "reason",
    header: "Reason",
    cell: (row) => <span className="t-body text-(--text-secondary)">{row.reason ?? "—"}</span>,
  };
  const status: Column<RequestRow> = { id: "status", header: "Status", cell: (row) => STATUS_BADGE[row.status] };
  const undo: Column<RequestRow> = {
    id: "undo",
    srHeader: "Actions",
    header: null,
    align: "right",
    cell: (row) => <HandledActions row={row} ctx={ctx} />,
  };
  const tails: Record<Tab, Column<RequestRow>[]> = {
    pending: [],
    approved: [...handled, undo],
    declined: [...handled, reason],
    all: [status, ...handled, reason],
  };
  return [...base, requested, ...tails[ctx.tab]];
}
