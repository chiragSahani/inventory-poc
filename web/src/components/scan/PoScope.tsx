import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { poOptions } from "../../lib/purchaseOrders";
import { Badge } from "../ui/Badge";

// Shown above the scanner when it was opened from a purchase order: what is still to come, per part.
export function PoScope({ id }: { id: string }): ReactElement {
  const po = useQuery(poOptions(id)).data;
  const open = po?.lines.filter((l) => l.receivedQty < l.qty) ?? [];
  return (
    <section aria-label="Receiving for a purchase order" className="rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 t-callout font-semibold text-(--text-primary)">
          Receiving for {id}
          {po ? ` · ${po.supplierName}` : ""}
        </p>
        <Link to={`/purchase-orders/${encodeURIComponent(id)}`} className="inline-flex min-h-(--control-md) items-center t-callout font-semibold text-(--text-brand) no-underline">
          Back to order
        </Link>
      </div>
      {po && open.length === 0 ? <p className="m-0 mt-1 t-footnote text-(--text-secondary)">Everything on this order has arrived.</p> : null}
      {open.length > 0 ? (
        <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
          {open.map((l) => (
            <li key={l.sku}>
              <Badge tone="info">{`${l.name}: ${l.receivedQty} of ${l.qty}`}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
