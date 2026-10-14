import { useState, type ReactElement } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchText } from "../hooks/useSearchText";
import { useUrlParams } from "../hooks/useUrlParams";
import { useAuth } from "../lib/auth";
import { CUSTOMERS_KEY, CUSTOMER_PAGE_SIZE, customersOptions, type Customer } from "../lib/customers";
import { formatNumber } from "../lib/format";
import { customerColumns } from "../components/customers/columns";
import { CustomerDialog } from "../components/customers/CustomerDialog";
import { CustomerRemoveDialog } from "../components/customers/CustomerRemoveDialog";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { Pagination } from "../components/ui/Pagination";
import { SearchField } from "../components/ui/SearchField";
import { Skeleton } from "../components/ui/Skeleton";

export function CustomersPage(): ReactElement {
  const auth = useAuth();
  const toast = useToast();
  const client = useQueryClient();
  const [params, change] = useUrlParams();
  const q = params.get("q") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const query = useQuery(customersOptions(q, page));
  const [text, setText] = useSearchText(q, (value) => change({ q: value, page: null }));
  const [editing, setEditing] = useState<{ customer: Customer | null } | null>(null);
  const [removing, setRemoving] = useState<Customer | null>(null);

  const role = auth.status === "signedIn" ? auth.user.role : null;
  // Managers see customers; only the owner adds or changes them.
  const canEdit = role === "admin";
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const refresh = (): Promise<void> => client.invalidateQueries({ queryKey: CUSTOMERS_KEY });
  const columns = customerColumns({ canEdit, canRemove: canEdit, onEdit: (customer) => setEditing({ customer }), onRemove: setRemoving });
  const add = canEdit ? (
    <Button icon="plus" onClick={() => setEditing({ customer: null })}>
      Add customer
    </Button>
  ) : null;

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-h1 text-(--text-primary)">Customers</h1>
          <p className="m-0 mt-1 t-small text-(--text-secondary)">{query.data ? `${formatNumber(total)} ${total === 1 ? "customer" : "customers"}` : " "}</p>
        </div>
        {add}
      </header>

      <Card as="section" aria-busy={query.isPending} className="mt-8 overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-(--border-subtle) p-4">
          <SearchField label="Search customer name" placeholder="Search customer name" value={text} onChange={setText} />
        </div>
        {query.isError && !query.data ? <Alert message={query.error.message} onRetry={() => void query.refetch()} /> : null}
        {query.isPending ? (
          <div aria-hidden="true" className="grid gap-3 p-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : null}
        {query.data && total === 0 && !q ? (
          <EmptyState icon="customers" title="No customers yet" text="No customers yet. Add the people and companies you give parts to." primary={add} />
        ) : null}
        {query.data && total === 0 && q ? <EmptyState icon="search" title="No customers match" text="Try another name." /> : null}
        {items.length > 0 ? <DataTable cards caption="Customers" columns={columns} rows={items} rowKey={(c) => c.id} /> : null}
        {query.data && total > CUSTOMER_PAGE_SIZE ? (
          <div className="flex justify-end border-t border-(--border-subtle) p-4">
            <Pagination page={page} pageSize={CUSTOMER_PAGE_SIZE} total={total} onChange={(p) => change({ page: String(p) })} />
          </div>
        ) : null}
      </Card>

      <CustomerDialog
        open={editing !== null}
        customer={editing?.customer ?? null}
        onClose={() => setEditing(null)}
        onSaved={(customer, added) => {
          setEditing(null);
          toast(added ? `Added ${customer.name}` : `Saved ${customer.name}`);
          void refresh();
        }}
      />
      <CustomerRemoveDialog
        customer={removing}
        onClose={() => setRemoving(null)}
        onDone={(customer) => {
          setRemoving(null);
          toast(`Removed ${customer.name}`);
          void refresh();
        }}
      />
    </main>
  );
}
