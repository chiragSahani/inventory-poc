import type { ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { timeAgo } from "../lib/format";
import { REORDERS_KEY, reorderText, reordersOptions, setReorderStatus, type Reorder } from "../lib/reorders";
import { QueryPanel } from "../components/dashboard/QueryPanel";
import { useToast } from "../components/Toast";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { ReorderRow } from "../components/ui/ReorderRow";

const meta = (r: Reorder): string => `asked by ${r.requestedByName} · ${timeAgo(r.createdAt)}`;

export function LowStockPage(): ReactElement {
  const auth = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const open = useQuery(reordersOptions("open"));
  const ordered = useQuery(reordersOptions("ordered"));
  const change = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ordered" | "dismissed" }) => setReorderStatus(id, status),
    onSettled: () => client.invalidateQueries({ queryKey: REORDERS_KEY }),
  });
  const decides = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");
  const items = open.data?.items ?? [];

  const copy = (): void => {
    navigator.clipboard
      .writeText(reorderText(items))
      .then(() => toast("List copied"))
      .catch(() => toast("Couldn't copy the list"));
  };

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-12 min-[900px]:px-12 min-[900px]:pt-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-title text-(--text-primary)">Low stock</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">Parts the store has asked the owner to order.</p>
        </div>
        <Button variant="secondary" icon="copy" disabled={items.length === 0} onClick={copy}>
          Copy list
        </Button>
      </header>

      {change.isError ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert message={change.error.message} />
        </div>
      ) : null}

      <div className="mt-8 grid gap-6">
        <QueryPanel
          title="To order"
          query={open}
          skeletons={3}
          emptyText="Nothing to order right now."
          row={(r) => (
            <ReorderRow
              key={r.id}
              name={r.partName}
              sku={r.sku}
              qty={r.qty}
              onHand={r.onHand}
              note={r.note}
              meta={meta(r)}
              actions={
                decides ? (
                  <div className="flex gap-2">
                    <Button
                      variant="tertiary"
                      size="sm"
                      aria-label={`Dismiss ${r.partName}`}
                      disabled={change.isPending}
                      onClick={() => change.mutate({ id: r.id, status: "dismissed" })}
                    >
                      Dismiss
                    </Button>
                    <Button
                      size="sm"
                      icon="check"
                      aria-label={`Mark ${r.partName} as ordered`}
                      disabled={change.isPending}
                      onClick={() => change.mutate({ id: r.id, status: "ordered" })}
                    >
                      Mark ordered
                    </Button>
                  </div>
                ) : null
              }
            />
          )}
        />
        {ordered.data && ordered.data.items.length > 0 ? (
          <QueryPanel
            title="On order"
            query={ordered}
            skeletons={2}
            emptyText="Nothing on order."
            row={(r) => (
              <ReorderRow key={r.id} name={r.partName} sku={r.sku} qty={r.qty} onHand={r.onHand} note={r.note} meta={meta(r)} ordered />
            )}
          />
        ) : null}
      </div>
    </main>
  );
}
