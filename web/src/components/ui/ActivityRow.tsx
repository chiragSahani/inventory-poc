import type { ReactElement } from "react";
import { Badge } from "./Badge";
import { Icon } from "./Icon";
import { rowClass } from "./Panel";

interface ActivityRowProps {
  kind: "issued" | "received";
  part: string;
  who: string;
  when: string;
  qty: number;
}

export function ActivityRow({ kind, part, who, when, qty }: ActivityRowProps): ReactElement {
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
          {issued ? "Issued to" : "Received by"} {who} · {when}
        </p>
      </div>
      <Badge tone={issued ? "neutral" : "success"}>{issued ? "Issued" : "Received"}</Badge>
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
