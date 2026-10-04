import type { ReactElement } from "react";
import { TYPE_LABEL, type InvoiceStatus, type InvoiceType } from "../../lib/invoices";
import { Badge } from "../ui/Badge";

export function TypeBadge({ type }: { type: InvoiceType }): ReactElement {
  return <Badge tone={type === "proforma" ? "info" : "neutral"}>{TYPE_LABEL[type]}</Badge>;
}

export function StatusBadge({ status }: { status: InvoiceStatus }): ReactElement {
  if (status === "to-review") return <Badge tone="warning" icon="alert">To review</Badge>;
  if (status === "added") return <Badge tone="success" icon="check">Added to stock</Badge>;
  if (status === "replaced") return <Badge tone="neutral">Replaced by tax invoice</Badge>;
  return <Badge tone="neutral">Saved as proforma</Badge>;
}
