import { useState, type ReactElement } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { formatNumber } from "../lib/format";
import { VENDORS_KEY, vendorsOptions, type Vendor } from "../lib/vendors";
import { vendorColumns } from "../components/vendors/columns";
import { VendorConfirmDialog, type VendorAction } from "../components/vendors/VendorConfirmDialog";
import { VendorDialog } from "../components/vendors/VendorDialog";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { Skeleton } from "../components/ui/Skeleton";

const DONE: Record<VendorAction, (name: string) => string> = {
  blacklist: (n) => `Blacklisted ${n}`,
  reinstate: (n) => `Reinstated ${n}`,
  delete: (n) => `Deleted ${n}`,
};

export function VendorsPage(): ReactElement {
  const auth = useAuth();
  const toast = useToast();
  const client = useQueryClient();
  const query = useQuery(vendorsOptions());
  const [editing, setEditing] = useState<{ vendor: Vendor | null } | null>(null);
  const [confirm, setConfirm] = useState<{ vendor: Vendor; action: VendorAction } | null>(null);

  const role = auth.status === "signedIn" ? auth.user.role : null;
  const manage = role === "admin" || role === "manager";
  const items = query.data?.items ?? [];
  const blacklisted = items.filter((v) => v.blacklisted).length;
  const refresh = (): Promise<void> => client.invalidateQueries({ queryKey: VENDORS_KEY });

  const columns = vendorColumns({
    canManage: manage,
    canDelete: role === "admin",
    onEdit: (vendor) => setEditing({ vendor }),
    onAction: (vendor, action) => setConfirm({ vendor, action }),
  });

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-12 min-[900px]:px-12 min-[900px]:pt-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-title text-(--text-primary)">Vendors</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">
            {query.data
              ? `${formatNumber(items.length)} ${items.length === 1 ? "vendor" : "vendors"}${blacklisted > 0 ? ` · ${formatNumber(blacklisted)} blacklisted` : ""}`
              : " "}
          </p>
        </div>
        {manage ? (
          <Button icon="plus" onClick={() => setEditing({ vendor: null })}>
            Add vendor
          </Button>
        ) : null}
      </header>

      <Card as="section" aria-busy={query.isPending} className="mt-6 overflow-hidden">
        {query.isError && !query.data ? <Alert message={query.error.message} onRetry={() => void query.refetch()} /> : null}
        {query.isPending ? (
          <div aria-hidden="true" className="grid gap-3 p-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : null}
        {query.data && items.length === 0 ? (
          <EmptyState
            icon="vendors"
            title={manage ? "Add your vendors" : "No vendors yet"}
            text={manage ? "Add the companies you buy parts from. Then you can link them to parts and filter the parts list by vendor." : "A manager will add the vendors."}
            primary={
              manage ? (
                <Button icon="plus" onClick={() => setEditing({ vendor: null })}>
                  Add vendor
                </Button>
              ) : null
            }
          />
        ) : null}
        {items.length > 0 ? <DataTable caption="Vendors" columns={columns} rows={items} rowKey={(v) => v.id} rowClass={(v) => (v.blacklisted ? "bg-(--bg-canvas)" : "")} /> : null}
      </Card>

      <VendorDialog
        open={editing !== null}
        vendor={editing?.vendor ?? null}
        onClose={() => setEditing(null)}
        onSaved={(vendor, added) => {
          setEditing(null);
          toast(added ? `Added ${vendor.name}` : `Saved ${vendor.name}`);
          void refresh();
        }}
      />
      <VendorConfirmDialog
        vendor={confirm?.vendor ?? null}
        action={confirm?.action ?? "blacklist"}
        onClose={() => setConfirm(null)}
        onDone={(vendor, action) => {
          setConfirm(null);
          toast(DONE[action](vendor.name));
          void refresh();
          void client.invalidateQueries({ queryKey: ["parts"] });
        }}
      />
    </main>
  );
}
