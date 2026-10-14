import { useState, type ReactElement } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { canSeeMoney, useAuth } from "../lib/auth";
import { formatDate, formatNumber, formatRupees } from "../lib/format";
import { HttpError } from "../lib/http";
import { poInvoicesOptions } from "../lib/invoices";
import { StatusBadge as InvoiceStatus, TypeBadge } from "../components/invoices/badges";
import { lineTotal, poOptions, type PoLine } from "../lib/purchaseOrders";
import { PoActions } from "../components/purchaseOrders/PoActions";
import { ShareDialog } from "../components/purchaseOrders/ShareDialog";
import { StatusBadge } from "../components/purchaseOrders/StatusBadge";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { Icon } from "../components/ui/Icon";
import { Skeleton } from "../components/ui/Skeleton";

const MAIN = "mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8";

function Back(): ReactElement {
  return (
    <Link to="/purchase-orders" className="inline-flex min-h-(--control-md) items-center gap-1 t-body-medium text-(--text-brand) no-underline">
      <Icon name="arrowLeft" size={16} />
      Purchase orders
    </Link>
  );
}

const lineColumns: Column<PoLine>[] = [
  {
    id: "part",
    header: "Part",
    rowHeader: true,
    cell: (l) => (
      <Link to={`/parts/${encodeURIComponent(l.sku)}`} className="t-body-medium text-(--text-brand) no-underline hover:underline">
        {l.name}
      </Link>
    ),
  },
  { id: "qty", header: "Ordered", align: "right", cell: (l) => <span className="tabular t-body">{formatNumber(l.qty)}</span> },
  {
    id: "got",
    header: "Received",
    align: "right",
    cell: (l) =>
      l.receivedQty >= l.qty ? (
        <Badge tone="success" icon="check">{`${formatNumber(l.receivedQty)} of ${formatNumber(l.qty)}`}</Badge>
      ) : (
        <span className="tabular t-body">{`${formatNumber(l.receivedQty)} of ${formatNumber(l.qty)}`}</span>
      ),
  },
];

const moneyColumns: Column<PoLine>[] = [
  { id: "rate", header: "Rate", align: "right", cell: (l) => <span className="tabular t-body">{l.rate === undefined ? "—" : formatRupees(l.rate)}</span> },
  { id: "gst", header: "GST", align: "right", cell: (l) => <span className="tabular t-body">{l.gstRate === undefined ? "—" : `${l.gstRate}%`}</span> },
  { id: "amount", header: "Amount", align: "right", cell: (l) => <span className="tabular t-body">{l.rate === undefined ? "—" : formatRupees(lineTotal(l))}</span> },
];

function Facts({ items }: { items: [string, string][] }): ReactElement {
  return (
    <dl className="m-0 mt-4 grid grid-cols-2 gap-x-6 gap-y-3 min-[700px]:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="t-small-medium text-(--text-secondary)">{k}</dt>
          <dd className="m-0 mt-0.5 t-body font-medium text-(--text-primary)">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function LinkedInvoices({ poId }: { poId: string }): ReactElement | null {
  const items = useQuery(poInvoicesOptions(poId)).data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Card as="section" aria-labelledby="po-invoices" className="mt-6 overflow-hidden">
      <h2 id="po-invoices" className="m-0 px-5 pt-5 t-h3">
        Invoices
      </h2>
      <ul aria-label="Invoices for this order" className="m-0 mt-2 list-none divide-y divide-(--border-subtle) p-0">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <Link to={`/invoices/${encodeURIComponent(i.id)}`} className="t-body-medium text-(--text-brand) no-underline hover:underline">
              {i.number}
            </Link>
            <span className="inline-flex items-center gap-2">
              <TypeBadge type={i.type} />
              <InvoiceStatus status={i.status} />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function PurchaseOrderPage(): ReactElement {
  const { id = "" } = useParams();
  const auth = useAuth();
  const toast = useToast();
  const query = useQuery(poOptions(id));
  const [sharing, setSharing] = useState<string | null>(null);
  const po = query.data;
  const money = canSeeMoney();
  const manage = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");

  if (query.isError) {
    const missing = query.error instanceof HttpError && query.error.status === 404;
    return (
      <main id="main" tabIndex={-1} className={MAIN}>
        <Back />
        <h1 className="m-0 mt-2 t-h1">{missing ? "Order not found" : "Couldn't load this order"}</h1>
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={missing ? "We can't find that purchase order." : query.error.message} onRetry={missing ? undefined : () => void query.refetch()} />
        </div>
      </main>
    );
  }
  if (!po) {
    return (
      <main id="main" tabIndex={-1} aria-busy="true" className={MAIN}>
        <Back />
        <h1 className="sr-only">Loading order</h1>
        <Skeleton className="mt-3 h-9 w-56" />
        <Skeleton className="mt-6 h-64 w-full" />
      </main>
    );
  }

  const facts: [string, string][] = [
    ["Vendor", po.supplierName],
    ["Expected", po.expectedOn ? formatDate(po.expectedOn) : "Not set"],
    ["Created", formatDate(po.createdAt)],
    ["Sent", po.orderedAt ? formatDate(po.orderedAt) : "Not yet"],
  ];

  return (
    <main id="main" tabIndex={-1} className={MAIN}>
      <Back />
      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 flex flex-wrap items-center gap-3 t-h1 text-(--text-primary)">
            {po.id}
            <StatusBadge po={po} />
          </h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">
            {manage && po.supplierId ? (
              <Link to={`/vendors/${encodeURIComponent(po.supplierId)}`} className="font-semibold text-(--text-brand) no-underline hover:underline">
                {po.supplierName}
              </Link>
            ) : (
              <span className="font-semibold">{po.supplierName}</span>
            )}
          </p>
        </div>
        <PoActions po={po} manage={manage} onShare={() => setSharing(po.id)} />
      </header>

      <Card className="mt-6 p-5">
        <h2 className="m-0 t-h3">Details</h2>
        <Facts items={facts} />
        {po.notes ? <p className="m-0 mt-4 whitespace-pre-wrap t-body text-(--text-secondary)">{po.notes}</p> : null}
      </Card>

      <Card as="section" aria-labelledby="po-lines" className="mt-6 overflow-hidden">
        <h2 id="po-lines" className="m-0 px-5 pt-5 t-h3">
          Parts
        </h2>
        <div className="mt-2">
          <DataTable cards caption={`Parts on ${po.id}`} columns={money ? [...lineColumns, ...moneyColumns] : lineColumns} rows={po.lines} rowKey={(l) => l.sku} />
        </div>
        {money && po.totals && po.totals.total > 0 ? (
          <dl className="m-0 ml-auto grid max-w-xs gap-1 border-t border-(--border-subtle) p-5">
            <div className="flex justify-between gap-6 t-body">
              <dt className="text-(--text-secondary)">Before GST</dt>
              <dd className="tabular m-0">{formatRupees(po.totals.subtotal)}</dd>
            </div>
            <div className="flex justify-between gap-6 t-body">
              <dt className="text-(--text-secondary)">GST</dt>
              <dd className="tabular m-0">{formatRupees(po.totals.gst)}</dd>
            </div>
            <div className="flex justify-between gap-6 t-h3">
              <dt>Total</dt>
              <dd className="tabular m-0">{formatRupees(po.totals.total)}</dd>
            </div>
          </dl>
        ) : null}
      </Card>

      {manage ? <LinkedInvoices poId={po.id} /> : null}

      <ShareDialog id={sharing} onClose={() => setSharing(null)} onCopied={() => toast("Order copied. Paste it in WhatsApp or an email.")} />
    </main>
  );
}
