import type { ReactElement } from "react";
import { canSeeMoney } from "../../lib/auth";
import { formatDate, formatNumber, formatRupees } from "../../lib/format";
import type { InvoiceRow } from "../../lib/invoices";
import { Button } from "../ui/Button";
import type { Column } from "../ui/DataTable";
import { StatusBadge, TypeBadge } from "./badges";

function SupplierCell({ row }: { row: InvoiceRow }): ReactElement {
  return (
    <>
      <span className="block t-body-medium text-(--text-primary)">{row.supplier}</span>
      <span className="t-mono t-caption text-(--text-secondary)">{row.number}</span>
    </>
  );
}

export function invoiceColumns(canApply: boolean, open: (row: InvoiceRow) => void): Column<InvoiceRow>[] {
  const columns: Column<InvoiceRow>[] = [
    { id: "supplier", header: "Supplier", rowHeader: true, cell: (r) => <SupplierCell row={r} /> },
    { id: "type", header: "Type", cell: (r) => <TypeBadge type={r.type} /> },
    {
      id: "received",
      header: "Received",
      cell: (r) => <span className="whitespace-nowrap t-body text-(--text-secondary)">{formatDate(r.receivedAt)}</span>,
    },
    { id: "items", header: "Items", align: "right", cell: (r) => <span className="t-body tabular">{formatNumber(r.items)}</span> },
    {
      id: "amount",
      header: "Amount",
      align: "right",
      cell: (r) => <span className="whitespace-nowrap t-body tabular">{formatRupees(r.amount ?? 0)}</span>,
    },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
    {
      id: "action",
      header: "Action",
      srHeader: "Action",
      align: "right",
      cell: (r) =>
        canApply && r.status === "to-review" ? (
          <Button variant="secondary" size="sm" aria-label={`Review invoice ${r.number} from ${r.supplier}`} onClick={() => open(r)}>
            Review
          </Button>
        ) : (
          <Button variant="ghost" size="sm" aria-label={`View invoice ${r.number} from ${r.supplier}`} onClick={() => open(r)}>
            View
          </Button>
        ),
    },
  ];
  return canSeeMoney() ? columns : columns.filter((c) => c.id !== "amount");
}