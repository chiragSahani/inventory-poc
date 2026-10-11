import { useState, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUrlParams } from "../hooks/useUrlParams";
import { useAuth } from "../lib/auth";
import { PO_KEY } from "../lib/purchaseOrders";
import { ageOf } from "../lib/format";
import {
  LOW_STOCK_KEY,
  lowStockOptions,
  orderMessage,
  orderQty,
  placeOrders,
  type LowStockItem,
  type LowStockList,
  type LowStockTab,
} from "../lib/lowStock";
import { useToast } from "../components/Toast";
import { CreatePoDialog } from "../components/lowStock/CreatePoDialog";
import { orderedColumns, toOrderColumns, type PickContext } from "../components/lowStock/columns";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { Panel } from "../components/ui/Panel";
import { SkeletonRow, SkeletonStat } from "../components/ui/Skeleton";
import { StatCard } from "../components/ui/StatCard";
import { Tabs, tabId } from "../components/ui/Tabs";

const outOfStock = (items: LowStockItem[]): Set<string> =>
  new Set(items.filter((i) => i.onHand <= 0).map((i) => i.partId));

function Stats({ data }: { data: LowStockList | undefined }): ReactElement {
  if (!data) {
    return (
      <div className="mt-8 grid gap-4 min-[600px]:grid-cols-3" aria-hidden="true">
        <SkeletonStat />
        <SkeletonStat />
        <SkeletonStat />
      </div>
    );
  }
  const { out, low, ordered } = data.totals;
  return (
    <div className="mt-8 grid gap-4 min-[600px]:grid-cols-3">
      <StatCard
        label="Out of stock"
        value={out}
        hint={out > 0 ? "Order these first" : "Nothing is out of stock"}
        tone={out > 0 ? "danger" : undefined}
      />
      <StatCard
        label="Low"
        value={low}
        hint={low > 0 ? "At or below the reorder level" : "Nothing is low"}
        tone={low > 0 ? "warning" : undefined}
      />
      <StatCard
        label="Ordered, not received"
        value={ordered}
        hint={data.oldestOrderedAt ? `Oldest ordered ${ageOf(data.oldestOrderedAt)} ago` : "Nothing on order"}
      />
    </div>
  );
}

function Loading(): ReactElement {
  return (
    <Card className="overflow-hidden">
      <ul className="m-0 list-none p-0" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonRow key={i} />
        ))}
      </ul>
    </Card>
  );
}

function MessagePanel({
  text,
  empty,
  onCopy,
  onCreatePo,
}: {
  text: string;
  empty: boolean;
  onCopy: () => void;
  /** Only for people who can order. */
  onCreatePo: (() => void) | null;
}): ReactElement {
  return (
    <Panel
      title="Message to the owner"
      content={
        <div className="px-5 pt-2 pb-5">
          <pre className="m-0 whitespace-pre-wrap rounded-(--radius-md) bg-(--bg-sunken) p-4 font-[inherit] t-body text-(--text-primary)">
            {empty ? "Pick parts in the list to build the message." : text}
          </pre>
          <Button variant={onCreatePo ? "secondary" : "primary"} icon="copy" className="mt-4 w-full" onClick={onCopy}>
            Copy list
          </Button>
          {onCreatePo ? (
            <Button icon="orders" className="mt-2 w-full" disabled={empty} onClick={onCreatePo}>
              Create purchase order
            </Button>
          ) : null}
          <p className="m-0 mt-3 t-caption text-(--text-secondary)">
            Paste it in WhatsApp or an email to the owner, then mark the parts as ordered.
          </p>
        </div>
      }
    />
  );
}

export function LowStockPage(): ReactElement {
  const auth = useAuth();
  const toast = useToast();
  const client = useQueryClient();
  const [search, change] = useUrlParams();
  const tab: LowStockTab = search.get("tab") === "ordered" ? "ordered" : "to-order";
  const query = useQuery(lowStockOptions(tab));
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const order = useMutation({
    mutationFn: placeOrders,
    onSuccess: (result) => {
      toast(result.message);
      setPicked(null);
      setQty({});
    },
    onError: (e) => setProblem(e.message),
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: LOW_STOCK_KEY }), client.invalidateQueries({ queryKey: PO_KEY })]),
  });

  const role = auth.status === "signedIn" ? auth.user.role : null;
  const canOrder = role === "admin" || role === "manager";
  const data = query.data;
  const items = data?.items ?? [];
  const selected = picked ?? outOfStock(items);
  const chosen = items
    .filter((i) => selected.has(i.partId))
    .map((i) => ({
      partId: i.partId,
      name: i.name,
      partNo: i.partNo ?? i.partId,
      qty: orderQty(qty[i.partId], i.suggestedQty),
    }));
  const message = orderMessage(chosen);

  const copy = (): void => {
    if (chosen.length === 0) {
      setProblem("Pick at least one part to put on the list.");
      return;
    }
    navigator.clipboard
      .writeText(message)
      .then(() => {
        setProblem(null);
        toast("List copied. Paste it in WhatsApp or an email.");
      })
      .catch(() => setProblem("Couldn't copy the list. Select the text in the preview and copy it instead."));
  };
  const markOrdered = (): void => {
    if (chosen.length === 0) {
      setProblem("Pick the parts you ordered first.");
      return;
    }
    setProblem(null);
    order.mutate(chosen.map(({ partId, qty: n }) => ({ partId, qty: n })));
  };
  const ctx: PickContext = {
    items,
    selected,
    qty,
    onToggle: (id, on) => {
      const next = new Set(selected);
      if (on) next.add(id);
      else next.delete(id);
      setPicked(next);
    },
    onToggleAll: (on) => setPicked(on ? new Set(items.map((i) => i.partId)) : new Set()),
    onQty: (id, value) => setQty((prev) => ({ ...prev, [id]: value })),
  };

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="m-0 t-h1 text-(--text-primary)">Low stock</h1>
          <p className="m-0 mt-1 t-small text-(--text-secondary)">
            Parts at or below their reorder level. Pick what to order and send the list to the owner.
          </p>
        </div>
        {canOrder && tab === "to-order" && items.length > 0 ? (
          <Button variant="secondary" icon="check" loading={order.isPending} onClick={markOrdered}>
            Mark as ordered
          </Button>
        ) : null}
      </header>

      <Stats data={data} />

      {problem ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={problem} />
        </div>
      ) : null}
      {query.isError && !data ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}

      <div className="mt-8">
        <Tabs
          id="low-stock"
          label="Low stock lists"
          value={tab}
          onChange={(t) => change({ tab: t === "ordered" ? t : null })}
          tabs={[
            { value: "to-order", label: "To order", count: data?.totals.toOrder },
            { value: "ordered", label: "Ordered", count: data?.totals.ordered },
          ]}
        />
      </div>

      <div
        role="tabpanel"
        id="low-stock-panel"
        aria-labelledby={tabId("low-stock", tab)}
        aria-busy={query.isPending}
        className="mt-3"
      >
        {query.isPending ? <Loading /> : null}
        {data && items.length === 0 ? (
          <Card>
            {tab === "to-order" ? (
              <EmptyState
                icon="check"
                title="Nothing to order"
                text="Every part is above its reorder level."
              />
            ) : (
              <EmptyState
                icon="check"
                title="Nothing on order"
                text="Parts you mark as ordered show here until they're received."
              />
            )}
          </Card>
        ) : null}
        {data && items.length > 0 && tab === "to-order" ? (
          <div className="grid items-start gap-6 min-[900px]:grid-cols-[1fr_340px]">
            <Card className="overflow-hidden">
              <DataTable
                cards
                caption="Parts to order"
                columns={toOrderColumns(ctx)}
                rows={items}
                rowKey={(i) => i.partId}
                rowClass={(i) => (selected.has(i.partId) ? "bg-(--bg-selected)" : "")}
              />
            </Card>
            <MessagePanel text={message} empty={chosen.length === 0} onCopy={copy} onCreatePo={canOrder ? () => setCreating(true) : null} />
          </div>
        ) : null}
        {data && items.length > 0 && tab === "ordered" ? (
          <Card className="overflow-hidden">
            <DataTable
              cards
              caption="Parts on order"
              columns={orderedColumns}
              rows={items}
              rowKey={(i) => i.partId}
            />
          </Card>
        ) : null}
      </div>
      <CreatePoDialog
        open={creating}
        onClose={() => setCreating(false)}
        items={chosen.map((c) => ({ partId: c.partId, name: c.name, qty: c.qty, supplierId: items.find((i) => i.partId === c.partId)?.supplierId }))}
      />
    </main>
  );
}
