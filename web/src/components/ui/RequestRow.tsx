import type { ReactElement } from "react";
import { Avatar } from "./Avatar";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { rowClass } from "./Panel";

export type RequestStatus = "pending" | "waiting" | "approved" | "declined";

interface RequestRowProps {
  partName: string;
  mechanic: string;
  /** "receive" is a delivery waiting to be added to stock. */
  kind?: "issue" | "receive";
  when: string;
  qty: number;
  status?: RequestStatus;
  busy?: boolean;
  onApprove: () => void;
  onDecline: () => void;
}

export function RequestRow({
  partName,
  mechanic,
  kind = "issue",
  when,
  qty,
  status = "pending",
  busy = false,
  onApprove,
  onDecline,
}: RequestRowProps): ReactElement {
  const decision = {
    pending: (
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={onDecline}
          aria-label={`Decline ${partName} for ${mechanic}`}
        >
          Decline
        </Button>
        <Button
          size="sm"
          icon="check"
          disabled={busy}
          onClick={onApprove}
          aria-label={`Approve ${partName} for ${mechanic}`}
        >
          Approve
        </Button>
      </div>
    ),
    waiting: (
      <Badge tone="info" icon="check">
        Awaiting second approval
      </Badge>
    ),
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
  }[status];
  return (
    <li className={rowClass}>
      <Avatar name={mechanic} />
      <div className="min-w-0 flex-1 basis-40">
        <p className="m-0 flex flex-wrap items-center gap-2 t-body-medium text-(--text-primary)">
          {partName}
          {kind === "receive" ? <Badge tone="info" size="sm">Stock in</Badge> : null}
        </p>
        <p className="m-0 t-small text-(--text-secondary)">
          {mechanic} · {when}
        </p>
      </div>
      <span className="t-h3 font-semibold tabular text-(--text-primary)">
        <span aria-hidden="true">×{qty}</span>
        <span className="sr-only">quantity {qty}</span>
      </span>
      {decision}
    </li>
  );
}
