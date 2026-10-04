import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useSearchText } from "../hooks/useSearchText";
import { useUrlParams } from "../hooks/useUrlParams";
import { useAuth } from "../lib/auth";
import { PO_TABS, PO_TAB_LABEL, poListOptions, type PoFilters, type PoTab } from "../lib/purchaseOrders";
import { vendorsOptions } from "../lib/vendors";
import { poColumns } from "../components/purchaseOrders/columns";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { SearchField } from "../components/ui/SearchField";
import { Select } from "../components/ui/Select";
import { SkeletonRow } from "../components/ui/Skeleton";
import { Tabs, tabId } from "../components/ui/Tabs";

const asTab = (v: string | null): PoTab => PO_TABS.find((t) => t === v) ?? "all";

function Empty({ filtered, tab, none }: { filtered: boolean; tab: PoTab; none: boolean }): ReactElement {
  if (none)
    return <EmptyState icon="orders" title="No purchase orders yet" text="Create one here, or from Low stock with one click for every vendor." />;
  if (filtered) return <EmptyState icon="search" title="No orders match" text="Try another search or vendor." />;
  return <EmptyState icon="orders" title={`No ${PO_TAB_LABEL[tab].toLowerCase()} orders`} text="They show here when there are some." />;
}

export function PurchaseOrdersPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  const [search, change] = useUrlParams();
  const filters: PoFilters = { tab: asTab(search.get("tab")), q: search.get("q") ?? "", supplier: search.get("vendor") ?? "" };
  const [text, setText] = useSearchText(filters.q, (q) => change({ q }));
  const query = useQuery(poListOptions(filters));
  const vendors = useQuery(vendorsOptions()).data?.items ?? [];
  const data = query.data;
  const rows = data?.items ?? [];
  const manage = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="m-0 t-title text-(--text-primary)">Purchase orders</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">What you have ordered from vendors, and what has arrived.</p>
        </div>
        {manage ? (
          <Button icon="plus" onClick={() => void navigate("/purchase-orders/new")}>
            New purchase order
          </Button>
        ) : null}
      </header>

      {query.isError && !data ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}

      <div className="mt-8">
        <Tabs
          id="orders"
          label="Order lists"
          value={filters.tab}
          onChange={(tab) => change({ tab: tab === "all" ? null : tab })}
          tabs={PO_TABS.map((t) => ({ value: t, label: PO_TAB_LABEL[t], count: data?.totals[t] }))}
        />
      </div>

      <Card as="section" aria-busy={query.isPending} className="mt-3 overflow-hidden">
        <div role="tabpanel" id="orders-panel" aria-labelledby={tabId("orders", filters.tab)}>
          <div className="flex flex-wrap items-end gap-3 border-b border-(--border-subtle) p-4">
            <SearchField label="Search order number or vendor" placeholder="Search order number or vendor" value={text} onChange={setText} />
            <Select
              label="Vendor"
              className="[&>label]:sr-only min-w-44"
              value={filters.supplier}
              placeholder="All vendors"
              options={vendors.map((v) => ({ value: v.id, label: v.name }))}
              onChange={(vendor) => change({ vendor })}
            />
          </div>
          {query.isPending ? (
            <ul className="m-0 list-none p-0" aria-hidden="true">
              {Array.from({ length: 5 }, (_, i) => (
                <SkeletonRow key={i} />
              ))}
            </ul>
          ) : null}
          {data && rows.length === 0 ? <Empty filtered={Boolean(filters.q || filters.supplier)} tab={filters.tab} none={data.totals.all === 0} /> : null}
          {rows.length > 0 ? (
            <DataTable cards caption={PO_TAB_LABEL[filters.tab]} columns={poColumns()} rows={rows} rowKey={(p) => p.id} onRowClick={(p) => void navigate(`/purchase-orders/${encodeURIComponent(p.id)}`)} />
          ) : null}
          <p aria-live="polite" className="sr-only">
            {data ? `${rows.length} ${rows.length === 1 ? "order" : "orders"}` : ""}
          </p>
        </div>
      </Card>
    </main>
  );
}
