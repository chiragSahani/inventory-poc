import type { ReactElement } from "react";
import { PO_TAB_LABEL, STATUS_TONE, type PurchaseOrder } from "../../lib/purchaseOrders";
import { Badge } from "../ui/Badge";

// The word always shows, so a status is never colour alone. Overdue is added beside it.
export function StatusBadge({ po }: { po: Pick<PurchaseOrder, "status" | "overdue"> }): ReactElement {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge tone={STATUS_TONE[po.status]}>{PO_TAB_LABEL[po.status]}</Badge>
      {po.overdue ? (
        <Badge tone="danger" icon="alert">
          Overdue
        </Badge>
      ) : null}
    </span>
  );
}
