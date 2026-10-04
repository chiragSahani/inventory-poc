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
  /** Optional trailing action, e.g. an Undo button. */
  action?: ReactNode;
}

const rowVerb = (kind: "issued" | "received", pending: boolean): string => {
  if (pending) return "Requested for";
  return kind === "issued" ? "Issued to" : "Received by";
};

export function ActivityRow({ kind, part, who, when, qty, pending = false, action }: ActivityRowProps): ReactElement {
  const issued = kind === "issued";
  return (
    <li className={rowClass}>
      <span
        className={`grid size-(--well-sm) shrink-0 place-items-center rounded-(--radius-lg) ${issued ? "bg-(--bg-sunken) text-(--text-primary)" : "bg-(--success-bg) text-(--success-fg)"}`}
      >
        <Icon name={issued ? "arrowUp" : "arrowDown"} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 t-body font-semibold text-(--text-primary)">{part}</p>
        <p className="m-0 t-subhead text-(--text-secondary)">
          {rowVerb(kind, pending)} {who} · {when}
        </p>
      </div>
      {pending ? <Badge tone="info">Awaiting approval</Badge> : <Badge tone={issued ? "neutral" : "success"}>{issued ? "Issued" : "Received"}</Badge>}
      {action}
      <span className="min-w-10 text-right t-panel font-bold tabular text-(--text-primary)">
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
