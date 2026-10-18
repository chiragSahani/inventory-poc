import type { ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePageInRange } from "../../hooks/usePageInRange";
import { MOVE_LABEL, partMovesOptions, partPurchasesOptions, type PartMove, type PartPurchase } from "../../lib/insights";
import { formatDate, formatNumber, whenOf } from "../../lib/format";
import { requestsOptions, type RequestRow } from "../../lib/requests";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { DataTable, type Column } from "../ui/DataTable";
import { EmptyState } from "../ui/EmptyState";
import { Pagination } from "../ui/Pagination";
import { SkeletonRow } from "../ui/Skeleton";

function Loading(): ReactElement {
  return (
    <ul className="m-0 list-none p-0" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <SkeletonRow key={i} />
      ))}
    </ul>
  );
}

const signed = (n: number): string => `${n > 0 ? "+" : "−"}${formatNumber(Math.abs(n))}`;

const moveColumns: Column<PartMove>[] = [
  { id: "when", header: "When", rowHeader: true, cell: (m) => <span className="whitespace-nowrap t-body">{whenOf(m.createdAt)}</span> },
  { id: "type", header: "What", cell: (m) => <Badge>{MOVE_LABEL[m.type] ?? m.type}</Badge> },
  {
    id: "qty",
    header: "Qty",
    align: "right",
    cell: (m) => (
      <span className="tabular">
        <span aria-hidden="true">{signed(m.qty)}</span>
        <span className="sr-only">{m.qty > 0 ? `plus ${m.qty}` : `minus ${Math.abs(m.qty)}`}</span>
      </span>
    ),
  },
  {
    id: "balance",
    header: "On hand",
    align: "right",
    cell: (m) => (
      <span className="whitespace-nowrap tabular">
        {formatNumber(m.before)} <span aria-hidden="true">→</span>
        <span className="sr-only"> to </span> {formatNumber(m.after)}
      </span>
    ),
  },
  { id: "who", header: "Who", cell: (m) => <span className="t-body">{m.byName ?? "—"}</span> },
  { id: "ref", header: "Reference", cell: (m) => <span className="t-mono t-caption text-(--text-secondary)">{m.ref ?? "—"}</span> },
];

// Every stock change, newest first, with the balance before and after. It is a record: nothing here can be edited.
export function MovementsTab({ sku, page, onPage }: { sku: string; page: number; onPage: (p: number) => void }): ReactElement {
  const q = useQuery(partMovesOptions(sku, page));
  usePageInRange(page, q.data?.limit ?? 1, q.data?.total, onPage);
  return (
    <Card as="section" aria-label="Movements" aria-busy={q.isPending} className="overflow-hidden">
      {q.isPending ? <Loading /> : null}
      {q.isError ? <Alert message={q.error.message} onRetry={() => void q.refetch()} /> : null}
      {q.data && q.data.items.length === 0 ? <EmptyState icon="history" title="No movements yet" text="Receiving or issuing this part adds a line here." /> : null}
      {q.data && q.data.items.length > 0 ? (
        <>
          <DataTable cards caption="Stock movements" columns={moveColumns} rows={q.data.items} rowKey={(m) => m.id} />
          <div className="flex items-center justify-between gap-3 border-t border-(--border-subtle) px-4 py-3">
            <p className="m-0 t-caption text-(--text-secondary)">Movements can't be edited. A mistake is fixed with an adjustment.</p>
            <Pagination page={page} pageSize={q.data.limit} total={q.data.total} onChange={onPage} />
          </div>
        </>
      ) : null}
    </Card>
  );
}

const REQUEST_STATUS: Record<RequestRow["status"], { label: string; tone: "warning" | "success" | "neutral" }> = {
  pending: { label: "Waiting", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  declined: { label: "Declined", tone: "neutral" },
};

const requestColumns: Column<RequestRow>[] = [
  { id: "id", header: "Request", rowHeader: true, cell: (r) => <span className="t-mono t-body">{r.id}</span> },
  { id: "mechanic", header: "Asked by", cell: (r) => <span className="t-body">{r.mechanic}</span> },
  { id: "qty", header: "Qty", align: "right", cell: (r) => <span className="tabular">{formatNumber(r.qty)}</span> },
  { id: "status", header: "Status", cell: (r) => <Badge tone={REQUEST_STATUS[r.status].tone}>{REQUEST_STATUS[r.status].label}</Badge> },
  { id: "when", header: "When", cell: (r) => <span className="whitespace-nowrap t-body text-(--text-secondary)">{whenOf(r.createdAt)}</span> },
];

export function RequestsTab({ sku }: { sku: string }): ReactElement {
  const q = useQuery(requestsOptions({ status: "all", q: sku, mechanic: "", sort: "newest", page: 1 }));
  const rows = (q.data?.items ?? []).filter((r) => r.sku === sku);
  return (
    <Card as="section" aria-label="Requests" aria-busy={q.isPending} className="overflow-hidden">
      {q.isPending ? <Loading /> : null}
      {q.isError ? <Alert message={q.error.message} onRetry={() => void q.refetch()} /> : null}
      {q.data && rows.length === 0 ? <EmptyState icon="requests" title="No requests for this part" text="Requests customers make for it show here." /> : null}
      {rows.length > 0 ? <DataTable cards caption="Requests for this part" columns={requestColumns} rows={rows} rowKey={(r) => r.id} /> : null}
    </Card>
  );
}

const STAGE: Record<string, { label: string; tone: "neutral" | "info" | "success" }> = {
  draft: { label: "Draft", tone: "neutral" },
  ordered: { label: "Ordered", tone: "info" },
  transit: { label: "On the way", tone: "info" },
  received: { label: "Received", tone: "success" },
};

const purchaseColumns: Column<PartPurchase>[] = [
  { id: "id", header: "Order", rowHeader: true, cell: (p) => <span className="t-mono t-body">{p.id}</span> },
  { id: "supplier", header: "Supplier", cell: (p) => <span className="t-body">{p.supplier}</span> },
  { id: "qty", header: "Qty", align: "right", cell: (p) => <span className="tabular">{formatNumber(p.qty)}</span> },
  { id: "stage", header: "Status", cell: (p) => <Badge tone={STAGE[p.stage]?.tone ?? "neutral"}>{STAGE[p.stage]?.label ?? p.stage}</Badge> },
  { id: "ordered", header: "Ordered", cell: (p) => <span className="whitespace-nowrap t-body text-(--text-secondary)">{p.orderedAt ? formatDate(p.orderedAt) : "—"}</span> },
  { id: "lead", header: "Took", align: "right", cell: (p) => <span className="tabular">{p.leadDays === null ? "—" : `${p.leadDays} days`}</span> },
];

export function PurchasesTab({ sku }: { sku: string }): ReactElement {
  const q = useQuery(partPurchasesOptions(sku));
  const rows = q.data?.items ?? [];
  return (
    <Card as="section" aria-label="Purchase history" aria-busy={q.isPending} className="overflow-hidden">
      {q.isPending ? <Loading /> : null}
      {q.isError ? <Alert message={q.error.message} onRetry={() => void q.refetch()} /> : null}
      {q.data && rows.length === 0 ? <EmptyState icon="invoices" title="Never ordered" text="Orders placed for this part show here, with how long each took to arrive." /> : null}
      {rows.length > 0 ? <DataTable cards caption="Purchase history" columns={purchaseColumns} rows={rows} rowKey={(p) => p.id} /> : null}
    </Card>
  );
}

interface SupplierRow {
  name: string;
  orders: number;
  avgDays: number | null;
  last: string | null;
}

export function suppliersOf(purchases: PartPurchase[]): SupplierRow[] {
  const by = new Map<string, PartPurchase[]>();
  for (const p of purchases) by.set(p.supplier, [...(by.get(p.supplier) ?? []), p]);
  return [...by].map(([name, list]) => {
    const days = list.flatMap((p) => (p.leadDays === null ? [] : [p.leadDays]));
    const received = list.flatMap((p) => (p.receivedAt ? [p.receivedAt] : [])).sort();
    return {
      name,
      orders: list.length,
      avgDays: days.length ? Math.round(days.reduce((a, d) => a + d, 0) / days.length) : null,
      last: received.at(-1) ?? null,
    };
  });
}

const supplierColumns: Column<SupplierRow>[] = [
  { id: "name", header: "Supplier", rowHeader: true, cell: (s) => <span className="t-body-medium">{s.name}</span> },
  { id: "orders", header: "Orders", align: "right", cell: (s) => <span className="tabular">{s.orders}</span> },
  { id: "avg", header: "Usually takes", align: "right", cell: (s) => <span className="tabular">{s.avgDays === null ? "—" : `${s.avgDays} days`}</span> },
  { id: "last", header: "Last delivery", cell: (s) => <span className="t-body text-(--text-secondary)">{s.last ? formatDate(s.last) : "—"}</span> },
];

export function SuppliersTab({ sku }: { sku: string }): ReactElement {
  const q = useQuery(partPurchasesOptions(sku));
  const rows = suppliersOf(q.data?.items ?? []);
  return (
    <Card as="section" aria-label="Suppliers" aria-busy={q.isPending} className="overflow-hidden">
      {q.isPending ? <Loading /> : null}
      {q.isError ? <Alert message={q.error.message} onRetry={() => void q.refetch()} /> : null}
      {q.data && rows.length === 0 ? <EmptyState icon="vendors" title="No suppliers yet" text="Suppliers you order this part from show here, with how reliably they deliver." /> : null}
      {rows.length > 0 ? <DataTable cards caption="Suppliers for this part" columns={supplierColumns} rows={rows} rowKey={(s) => s.name} /> : null}
    </Card>
  );
}
