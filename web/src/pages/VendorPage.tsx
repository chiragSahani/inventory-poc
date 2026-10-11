import type { ReactElement } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { canSeeMoney, useAuth } from "../lib/auth";
import { formatDate, formatNumber, formatRupees } from "../lib/format";
import { HttpError } from "../lib/http";
import { vendorOverviewOptions } from "../lib/vendors";
import { poColumns } from "../components/purchaseOrders/columns";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { Icon } from "../components/ui/Icon";
import { Skeleton } from "../components/ui/Skeleton";

const MAIN = "mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8";

function Tile({ label, value, hint }: { label: string; value: string; hint: string }): ReactElement {
  return (
    <Card className="p-5">
      <p className="m-0 t-small-medium text-(--text-secondary)">{label}</p>
      <p className="m-0 mt-1 t-display text-(--text-primary)">{value}</p>
      <p className="m-0 mt-1 t-small-medium text-(--text-secondary)">{hint}</p>
    </Card>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactElement }): ReactElement {
  return (
    <Card as="section" aria-labelledby={id} className="mt-6 overflow-hidden">
      <h2 id={id} className="m-0 px-5 pt-5 t-h3">
        {title}
      </h2>
      <div className="mt-2">{children}</div>
    </Card>
  );
}

const Empty = ({ text }: { text: string }): ReactElement => <p className="m-0 px-5 pb-5 t-body text-(--text-secondary)">{text}</p>;

type PartRow = { sku: string; name: string; supplierPartNo?: string; lastCost?: number };
const partColumns: Column<PartRow>[] = [
  {
    id: "name",
    header: "Part",
    rowHeader: true,
    cell: (p) => (
      <Link to={`/parts/${encodeURIComponent(p.sku)}`} className="t-body-medium text-(--text-brand) no-underline hover:underline">
        {p.name}
      </Link>
    ),
  },
  { id: "no", header: "Supplier part no.", cell: (p) => <span className="t-body t-mono">{p.supplierPartNo ?? "—"}</span> },
];

const costColumn: Column<PartRow> = {
  id: "cost",
  header: "Last cost",
  align: "right",
  cell: (p) => <span className="tabular t-body">{p.lastCost === undefined ? "—" : formatRupees(p.lastCost)}</span>,
};

export function VendorPage(): ReactElement {
  const { id = "" } = useParams();
  const auth = useAuth();
  const navigate = useNavigate();
  const query = useQuery(vendorOverviewOptions(id));
  const money = canSeeMoney();
  const manage = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");
  const back = (
    <Link to="/vendors" className="inline-flex min-h-(--control-md) items-center gap-1 t-body-medium text-(--text-brand) no-underline">
      <Icon name="arrowLeft" size={16} />
      Vendors
    </Link>
  );

  if (query.isError) {
    const missing = query.error instanceof HttpError && query.error.status === 404;
    return (
      <main id="main" tabIndex={-1} className={MAIN}>
        {back}
        <h1 className="m-0 mt-2 t-h1">{missing ? "Vendor not found" : "Couldn't load this vendor"}</h1>
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={missing ? "We can't find that vendor." : query.error.message} onRetry={missing ? undefined : () => void query.refetch()} />
        </div>
      </main>
    );
  }
  const data = query.data;
  if (!data) {
    return (
      <main id="main" tabIndex={-1} aria-busy="true" className={MAIN}>
        {back}
        <h1 className="sr-only">Loading vendor</h1>
        <Skeleton className="mt-3 h-9 w-64" />
        <Skeleton className="mt-6 h-40 w-full" />
      </main>
    );
  }
  const { supplier: v, stats } = data;
  const contact: [string, string | undefined][] = [
    ["Contact person", v.contactName],
    ["WhatsApp", v.waPhone],
    ["Email", v.email],
    ["GSTIN", v.gstin],
    ["Payment terms", v.paymentTerms],
    ["Usual lead time", `${v.leadDays} days`],
  ];

  return (
    <main id="main" tabIndex={-1} className={MAIN}>
      {back}
      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <h1 className="m-0 flex flex-wrap items-center gap-3 t-h1 text-(--text-primary)">
          {v.name}
          {v.blacklisted ? <Badge tone="danger" icon="alert">Blacklisted</Badge> : null}
        </h1>
        {manage && !v.blacklisted ? (
          <Button icon="plus" onClick={() => void navigate(`/purchase-orders/new?vendor=${encodeURIComponent(v.id)}`)}>
            New purchase order
          </Button>
        ) : null}
      </header>
      {v.blacklisted && v.blacklistReason ? <p className="m-0 mt-1 t-body text-(--text-secondary)">{v.blacklistReason}</p> : null}

      <div className={`mt-6 grid gap-4 min-[600px]:grid-cols-2 ${money ? "min-[1100px]:grid-cols-4" : "min-[1100px]:grid-cols-3"}`}>
        <Tile label="Open orders" value={formatNumber(stats.openOrders)} hint="Sent and not all received" />
        <Tile label="Average lead time" value={stats.avgLeadDays === null ? "—" : `${stats.avgLeadDays} days`} hint="From order to delivery" />
        <Tile label="On time" value={stats.onTimePct === null ? "—" : `${stats.onTimePct}%`} hint="Delivered by the expected date" />
        {money ? <Tile label="Spend this year" value={stats.spendThisYear ? formatRupees(stats.spendThisYear) : "—"} hint="Orders sent, with GST" /> : null}
      </div>

      <Card as="section" aria-labelledby="vendor-contact" className="mt-6 p-5">
        <h2 id="vendor-contact" className="m-0 t-h3">
          Contact
        </h2>
        <dl className="m-0 mt-3 grid grid-cols-2 gap-x-6 gap-y-3 min-[900px]:grid-cols-3">
          {contact.map(([k, val]) => (
            <div key={k}>
              <dt className="t-small-medium text-(--text-secondary)">{k}</dt>
              <dd className="m-0 mt-0.5 t-body font-medium text-(--text-primary)">{val ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Section id="vendor-parts" title="Parts they supply">
        {data.parts.length === 0 ? <Empty text="No parts are linked to this vendor yet." /> : <DataTable cards caption="Parts from this vendor" columns={money ? [...partColumns, costColumn] : partColumns} rows={data.parts} rowKey={(p) => p.sku} />}
      </Section>
      <Section id="vendor-orders" title="Purchase orders">
        {data.orders.length === 0 ? <Empty text="No orders yet." /> : <DataTable cards caption="Orders to this vendor" columns={poColumns()} rows={data.orders} rowKey={(o) => o.id} />}
      </Section>
      <Section id="vendor-invoices" title="Invoices">
        {data.invoices.length === 0 ? (
          <Empty text="No invoices from this vendor yet." />
        ) : (
          <ul aria-label="Invoices from this vendor" className="m-0 list-none divide-y divide-(--border-subtle) p-0">
            {data.invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <Link to={`/invoices/${encodeURIComponent(i.id)}`} className="t-body-medium text-(--text-brand) no-underline hover:underline">
                  {i.number}
                </Link>
                <span className="t-caption text-(--text-secondary)">{`${i.type === "proforma" ? "Proforma" : "Tax invoice"} · ${formatDate(i.receivedAt)}`}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </main>
  );
}
