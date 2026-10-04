import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import {
  inboxOptions,
  lowStockOptions,
  movementsOptions,
  pendingRequestsOptions,
  summaryOptions,
  type PendingRequest,
  type Summary,
} from "../lib/dashboard";
import { ageOf, countOf, timeAgo } from "../lib/format";
import { useDecisions, type LocalStatus } from "../hooks/useDecisions";
import { DeclineDialog } from "../components/dashboard/DeclineDialog";
import { QueryPanel } from "../components/dashboard/QueryPanel";
import { ActivityRow } from "../components/ui/ActivityRow";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { InvoiceRow } from "../components/ui/InvoiceRow";
import { RequestRow, type RequestStatus } from "../components/ui/RequestRow";
import { Skeleton, SkeletonStat } from "../components/ui/Skeleton";
import { StatCard } from "../components/ui/StatCard";
import { StockRow } from "../components/ui/StockRow";
import { Toast } from "../components/ui/Toast";

const STEPS = ["Add your parts", "Print labels", "Scan to issue or receive"];

function subtitle(first: string, waiting: number): string {
  if (waiting === 0) return "Nothing is waiting for you.";
  const verb = waiting === 1 ? "is" : "are";
  return `Welcome back, ${first}. ${countOf(waiting, "request")} ${verb} waiting for you.`;
}

function Stats({ summary, waiting }: { summary: Summary | undefined; waiting: number }): ReactElement {
  if (!summary) {
    return (
      <>
        {[0, 1, 2, 3].map((i) => (
          <SkeletonStat key={i} />
        ))}
      </>
    );
  }
  const empty = summary.parts === 0;
  const oldest = summary.oldestPendingAt ? `Oldest is ${ageOf(summary.oldestPendingAt)} old` : "Nothing to approve";
  return (
    <>
      <StatCard
        label="Waiting for approval"
        value={waiting}
        hint={waiting > 0 ? oldest : "Nothing to approve"}
        tone="brand"
        href="/requests"
      />
      <StatCard
        label="Low stock"
        value={summary.lowStock}
        hint={summary.outOfStock > 0 ? `${summary.outOfStock} are out of stock` : "None are out of stock"}
        tone="warning"
        href="/low-stock"
      />
      <StatCard
        label="Parts in the list"
        value={summary.parts}
        hint={empty ? "Add your first part" : `Across ${countOf(summary.categories, "category", "categories")}`}
        href="/parts"
      />
      <StatCard
        label="Labels to print"
        value={summary.labelsToPrint}
        hint={summary.newPartsForLabels > 0 ? `From ${countOf(summary.newPartsForLabels, "new part")}` : "Nothing to print"}
        href="/parts?filter=unprinted"
      />
    </>
  );
}

function HowItWorks(): ReactElement {
  return (
    <section aria-labelledby="how" className="mx-auto mt-8 max-w-md">
      <h2 id="how" className="m-0 t-panel text-(--text-primary)">
        How it works
      </h2>
      <ol className="m-0 mt-3 list-none space-y-3 p-0">
        {STEPS.map((step, i) => (
          <li key={step} className="flex items-center gap-3 t-body text-(--text-primary)">
            <span className="grid size-(--control-sm) shrink-0 place-items-center rounded-full bg-(--bg-muted) t-subhead tabular">
              {i + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function DashboardPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  const decisions = useDecisions();
  const [declining, setDeclining] = useState<PendingRequest | null>(null);
  const summary = useQuery(summaryOptions());
  const requests = useQuery(pendingRequestsOptions());
  const lowStock = useQuery(lowStockOptions());
  const movements = useQuery(movementsOptions());
  const inbox = useQuery(inboxOptions());
  if (auth.status !== "signedIn") return <></>;

  const { user } = auth;
  const myRole = user.role === "admin" ? "admin" : "manager";
  const waiting = Math.max(0, (summary.data?.pendingRequests ?? 0) - decisions.resolved);
  const emptyStore = summary.data?.parts === 0;
  const statusOf = (r: PendingRequest): RequestStatus => {
    const local: LocalStatus | undefined = decisions.local[r.id];
    if (local) return local;
    return r.approvedBy.includes(myRole) ? "waiting" : "pending";
  };

  return (
    <main
      id="main"
      tabIndex={-1}
      aria-busy={summary.isPending}
      className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-title text-(--text-primary)">Dashboard</h1>
          {summary.data ? (
            <p className="m-0 mt-1 t-body text-(--text-secondary)">
              {subtitle(user.name.split(" ")[0] ?? user.name, waiting)}
            </p>
          ) : (
            <Skeleton className="mt-2 h-5 w-72 max-w-full" />
          )}
        </div>
        <div className="flex gap-3">
          <Button variant="secondary" icon="plus" onClick={() => navigate("/parts?add=1")}>
            Add part
          </Button>
          <Button icon="scan" onClick={() => navigate("/scan")}>
            Scan a part
          </Button>
        </div>
      </header>

      {decisions.error ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert message={decisions.error} />
        </div>
      ) : null}

      <div className="mt-8 grid grid-cols-2 gap-4 min-[1200px]:grid-cols-4">
        <Stats summary={summary.data} waiting={waiting} />
      </div>
      {summary.isError && !summary.data ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert message={summary.error.message} onRetry={() => void summary.refetch()} />
        </div>
      ) : null}

      {emptyStore ? (
        <div className="mt-6 rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) shadow-e1">
          <EmptyState
            icon="parts"
            title="Your parts list is empty"
            text="Add the parts you keep in the store. Then print labels and start scanning."
            primary={
              <Button icon="plus" onClick={() => navigate("/parts?add=1")}>
                Add your first part
              </Button>
            }
            secondary={
              <Button variant="secondary" onClick={() => navigate("/parts?import=1")}>
                Import from an invoice
              </Button>
            }
          />
          <HowItWorks />
          <div className="pb-8" />
        </div>
      ) : (
        <div className="mt-6 grid gap-6 min-[1200px]:grid-cols-[1.3fr_1fr]">
          <div className="flex flex-col gap-6">
            <QueryPanel
              title="Needs your approval"
              link={{ to: "/requests", label: "All requests" }}
              query={requests}
              count={waiting}
              skeletons={4}
              emptyText="No requests waiting"
              row={(r) => (
                <RequestRow
                  key={r.id}
                  partName={r.partName}
                  mechanic={r.mechanic}
                  when={timeAgo(r.createdAt)}
                  qty={r.qty}
                  status={statusOf(r)}
                  onApprove={() => decisions.approve(r.id)}
                  onDecline={() => setDeclining(r)}
                />
              )}
            />
            <QueryPanel
              title="Recent movements"
              link={{ to: "/parts", label: "See all" }}
              query={movements}
              skeletons={3}
              emptyText="No movements yet"
              row={(m) => (
                <ActivityRow key={m.id} kind={m.kind} part={m.partName} who={m.who} when={timeAgo(m.at)} qty={m.qty} />
              )}
            />
          </div>
          <div className="flex flex-col gap-6">
            <QueryPanel
              title="Low stock"
              link={{ to: "/low-stock", label: "Order list" }}
              query={lowStock}
              skeletons={4}
              emptyText="Nothing needs ordering"
              row={(p) => <StockRow key={p.sku} name={p.name} sku={p.sku} onHand={p.onHand} reorderAt={p.reorderAt} />}
            />
            <QueryPanel
              title="Invoice inbox"
              link={{ to: "/invoices", label: "Review" }}
              query={inbox}
              skeletons={3}
              emptyText="No new invoices"
              row={(i) => (
                <InvoiceRow
                  key={i.id}
                  supplier={i.supplier}
                  number={i.number}
                  when={timeAgo(i.at)}
                  kind={i.kind}
                />
              )}
            />
          </div>
        </div>
      )}

      <DeclineDialog
        open={declining !== null}
        onCancel={() => setDeclining(null)}
        onConfirm={(reason) => {
          if (declining) decisions.decline(declining.id, reason || undefined);
          setDeclining(null);
        }}
      />

      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 grid place-items-center px-4 min-[900px]:bottom-6">
        {decisions.toast ? (
          <div className="pointer-events-auto">
            <Toast
              key={decisions.toast.requestId + decisions.toast.message}
              message={decisions.toast.message}
              actionLabel="Undo"
              onAction={() => decisions.undo(decisions.toast?.requestId ?? "")}
              onClose={decisions.closeToast}
            />
          </div>
        ) : null}
      </div>
    </main>
  );
}
