import type { ReactElement, ReactNode } from "react";
import { formatNumber } from "../../lib/format";
import { Badge } from "./Badge";
import { rowClass } from "./Panel";

interface ReorderRowProps {
  name: string;
  sku: string;
  qty: number;
  onHand: number;
  note?: string;
  /** "asked by Sam · 25 min ago" */
  meta: string;
  ordered?: boolean;
  actions?: ReactNode;
}

export function ReorderRow({ name, sku, qty, onHand, note, meta, ordered = false, actions }: ReorderRowProps): ReactElement {
  return (
    <li className={rowClass}>
      <div className="min-w-0 flex-1 basis-48">
        <p className="m-0 t-body font-semibold text-(--text-primary)">{name}</p>
        <p className="m-0 t-subhead text-(--text-secondary)">
          <span className="t-mono">{sku}</span> · {meta}
        </p>
        {note ? <p className="m-0 mt-1 t-subhead text-(--text-primary)">{note}</p> : null}
      </div>
      <div className="text-right">
        <p className="m-0 t-panel font-bold tabular text-(--text-primary)">
          <span aria-hidden="true">×{formatNumber(qty)}</span>
          <span className="sr-only">order {formatNumber(qty)}</span>
        </p>
        <p className="m-0 t-subhead tabular text-(--text-secondary)">{formatNumber(onHand)} left</p>
      </div>
      {ordered ? <Badge tone="info" icon="check">Ordered</Badge> : null}
      {actions}
    </li>
  );
}
