import type { ReactElement, ReactNode } from "react";
import { Badge } from "./Badge";
import { Icon } from "./Icon";
import { rowClass } from "./Panel";

interface ActivityRowProps {
  kind: "issued" | "received";
  part: string;
  who: string;
  when: string;
  qty: number;
  /** A request that still needs approval: no stock has moved yet. */
  pending?: boolean;
  /** Saved on this device only: waiting for the connection, or refused when it tried. */
  sync?: "queued" | "failed";
  /** Optional trailing action, e.g. an Undo button. */
  action?: ReactNode;
}

const rowVerb = (kind: "issued" | "received", pending: boolean, sync?: "queued" | "failed"): string => {
  if (sync) return kind === "issued" ? "Issue to" : "Receive, by";
  if (pending) return "Requested for";
  return kind === "issued" ? "Issued to" : "Received by";
};

function rowBadge(kind: "issued" | "received", pending: boolean, sync?: "queued" | "failed"): ReactElement {
  if (sync === "queued") return <Badge tone="warning" icon="alert">Waiting to sync</Badge>;
  if (sync === "failed") return <Badge tone="danger" icon="alert">Not saved</Badge>;
  if (pending) return <Badge tone="info">Awaiting approval</Badge>;
  return kind === "issued" ? <Badge tone="neutral">Issued</Badge> : <Badge tone="success">Received</Badge>;
}

export function ActivityRow({ kind, part, who, when, qty, pending = false, sync, action }: ActivityRowProps): ReactElement {
  const issued = kind === "issued";
  const badge = rowBadge(kind, pending, sync);
  return (
    <li className={rowClass}>
      <span
        className={`grid size-(--well-sm) shrink-0 place-items-center rounded-(--radius-lg) ${issued ? "bg-(--bg-sunken) text-(--text-primary)" : "bg-(--success-bg) text-(--success-fg)"}`}
      >
        <Icon name={issued ? "arrowUp" : "arrowDown"} />
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="m-0 t-body-medium text-(--text-primary)">{part}</p>
        <p className="m-0 t-small-medium text-(--text-secondary)">
          {rowVerb(kind, pending, sync)} {who} · {when}
        </p>
      </div>
      {badge}
      {action}
      <span className="min-w-10 text-right t-h3 font-semibold tabular text-(--text-primary)">
        <span aria-hidden="true">
          {issued ? "−" : "+"}
          {qty}
        </span>
        <span className="sr-only">
          {issued ? "minus" : "plus"} {qty}
        </span>
      </span>
    </li>
  );
}
