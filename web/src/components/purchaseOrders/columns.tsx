import { Link } from "react-router-dom";
import { formatDate, formatRupees } from "../../lib/format";
import type { PurchaseOrder } from "../../lib/purchaseOrders";
import type { Column } from "../ui/DataTable";
import { StatusBadge } from "./StatusBadge";

export function poColumns(): Column<PurchaseOrder>[] {
  return [
    {
      id: "id",
      header: "Order",
      rowHeader: true,
      cell: (p) => (
        <Link to={`/purchase-orders/${encodeURIComponent(p.id)}`} className="t-callout font-semibold text-(--text-brand) no-underline hover:underline">
          {p.id}
        </Link>
      ),
    },
    { id: "vendor", header: "Vendor", cell: (p) => <span className="t-callout">{p.supplierName}</span> },
    { id: "status", header: "Status", cell: (p) => <StatusBadge po={p} /> },
    { id: "expected", header: "Expected", cell: (p) => <span className="t-callout">{p.expectedOn ? formatDate(p.expectedOn) : "—"}</span> },
    { id: "items", header: "Parts", align: "right", cell: (p) => <span className="tabular t-callout">{p.lines.length}</span> },
    {
      id: "total",
      header: "Total",
      align: "right",
      cell: (p) => <span className="tabular t-callout">{p.totals.total > 0 ? formatRupees(p.totals.total) : "—"}</span>,
    },
  ];
}
