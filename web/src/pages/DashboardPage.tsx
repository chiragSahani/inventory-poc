import { Suspense, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUrlParams } from "../hooks/useUrlParams";
import { canSeeMoney, useAuth } from "../lib/auth";
import { pendingRequestsOptions, summaryOptions, type PendingRequest } from "../lib/dashboard";
import { PERIOD_OPTIONS, dashboardOptions, refreshInsights, type Dashboard, type DashboardParams, type PeriodKey } from "../lib/insights";
import { ageOf, countOf, formatDeltaPct, formatINR, formatRelative } from "../lib/format";
import { useDecisions, type LocalStatus } from "../hooks/useDecisions";
import { Sparkline } from "../components/charts/lazy";
import { ConsumptionCard } from "../components/dashboard/ConsumptionCard";
import { DeclineDialog } from "../components/dashboard/DeclineDialog";
import { StockCountTile } from "../components/dashboard/StockCountTile";
import { KpiCard } from "../components/dashboard/KpiCard";
import { MostUsedTable } from "../components/dashboard/MostUsedTable";
import { QueryPanel } from "../components/dashboard/QueryPanel";
import { RunsOutSoonest } from "../components/dashboard/RunsOutSoonest";
import { StockHealthCard } from "../components/dashboard/StockHealthCard";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { RequestRow, type RequestStatus } from "../components/ui/RequestRow";
import { Select } from "../components/ui/Select";
import { Skeleton, SkeletonStat } from "../components/ui/Skeleton";
import { Toast } from "../components/ui/Toast";

const STEPS = ["Add your parts", "Print labels", "Scan to issue or receive"];

function subtitle(first: string, waiting: number): string {
  if (waiting === 0) return "Nothing is waiting for you.";
  const verb = waiting === 1 ? "is" : "are";
  return `Welcome back, ${first}. ${countOf(waiting, "request")} ${verb} waiting for you.`;
}

const asPeriod = (v: string | null): PeriodKey => (v === "week" || v === "quarter" ? v : "month");

function Kpis({ data, waiting, parts }: { data: Dashboard | undefined; waiting: number; parts: number | undefined }): ReactElement {
  if (!data) {
    return (
      <>
        {[0, 1, 2, 3].map((i) => (
          <SkeletonStat key={i} />
        ))}
      </>
    );
  }
  const { kpis, period } = data;
  const stockValue = canSeeMoney() ? kpis.stockValue : undefined;
  const consumption = canSeeMoney() ? kpis.consumption : undefined;
  const reorder = kpis.toReorder;
  const spark = (values: number[]): ReactElement => (
    <Suspense fallback={null}>
      <Sparkline values={values} />
    </Suspense>
  );
  return (
    <>
      {stockValue ? (
        <KpiCard
          label="Stock value"
          icon="parts"
          href="/parts"
          info={`What the parts on the shelves are worth at cost. Exactly ${formatINR(stockValue.value)}.`}
          value={formatINR(stockValue.value, { compact: true })}
          delta={{ change: formatDeltaPct(stockValue.deltaPct, "up"), against: period.previousLabel }}
          spark={spark(stockValue.spark)}
        />
      ) : (
        <KpiCard label="Parts in store" icon="parts" href="/parts" info="How many different parts are on your list." value={parts === undefined ? "" : String(parts)} />
      )}
      <KpiCard
        label="Parts to reorder"
        icon="lowStock"
        href="/low-stock"
        info="Parts that are out of stock or at or below their reorder level."
        value={String(reorder.count)}
        context={
          <>
            <span className="font-medium text-(--danger-fg)">{`${reorder.out} out of stock`}</span>
            {" · "}
            <span className="font-medium text-(--warning-fg)">{`${reorder.low} low`}</span>
          </>
        }
      />
      <KpiCard
        label="Requests waiting"
        icon="requests"
        href="/requests"
        info="Issue requests that still need an approval."
        value={String(waiting)}
        context={waiting > 0 && kpis.requests.oldestAt ? `Oldest is ${ageOf(kpis.requests.oldestAt)} old` : "Nothing to approve"}
      />
      {consumption ? (
        <KpiCard
          label={`Consumption ${period.label.toLowerCase()}`}
          icon="chart"
          href="/parts"
          info={`The value of parts issued ${period.label.toLowerCase()}. Exactly ${formatINR(consumption.value)}.`}
          value={formatINR(consumption.value, { compact: true })}
          delta={{ change: formatDeltaPct(consumption.deltaPct, "down"), against: period.previousLabel }}
          spark={spark(consumption.bars.map((b) => b.value))}
        />
      ) : null}
    </>
  );
}

function HowItWorks(): ReactElement {
  return (
    <section aria-labelledby="how" className="mx-auto mt-8 max-w-md">
      <h2 id="how" className="m-0 t-h3 text-(--text-primary)">
        How it works
      </h2>
      <ol className="m-0 mt-3 list-none space-y-3 p-0">
        {STEPS.map((step, i) => (
          <li key={step} className="flex items-center gap-3 t-body text-(--text-primary)">
            <span className="grid size-(--control-sm) shrink-0 place-items-center rounded-full bg-(--bg-muted) t-small-medium tabular">{i + 1}</span>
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
  const [search, change] = useUrlParams();
  const [declining, setDeclining] = useState<PendingRequest | null>(null);
  const params: DashboardParams = {
    period: asPeriod(search.get("period")),
    category: search.get("category") ?? "",
    mechanic: search.get("mechanic") ?? "",
    machine: search.get("machine") ?? "",
  };
  const summary = useQuery(summaryOptions());
  const dash = useQuery(dashboardOptions(params));
  const requests = useQuery(pendingRequestsOptions());
  const queryClient = useQueryClient();
  const refresh = useMutation({ mutationFn: refreshInsights, onSuccess: () => queryClient.invalidateQueries() });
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
  const data = dash.data;
  const money = canSeeMoney();

  return (
    <main id="main" tabIndex={-1} aria-busy={dash.isPending} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="m-0 t-h1 text-(--text-primary)">Dashboard</h1>
          {summary.data ? (
            <p className="m-0 mt-1 t-small text-(--text-secondary)">{subtitle(user.name.split(" ")[0] ?? user.name, waiting)}</p>
          ) : (
            <Skeleton className="mt-1 h-4.5 w-72 max-w-full" />
          )}
        </div>
        <div className="flex items-center gap-2">
          {user.role === "admin" ? (
            <Button variant="secondary" size="sm" loading={refresh.isPending} onClick={() => refresh.mutate()}>
              Refresh figures
            </Button>
          ) : null}
          <Select
            label="Period"
            size="sm"
            className="[&>label]:sr-only [&>div]:mt-0 min-w-40"
            value={params.period}
            options={PERIOD_OPTIONS}
            onChange={(p) => change({ period: p === "month" ? null : p })}
          />
        </div>
      </header>

      {decisions.error ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert message={decisions.error} />
        </div>
      ) : null}
      {dash.isError && !data ? (
        <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert message={dash.error.message} onRetry={() => void dash.refetch()} />
        </div>
      ) : null}

      {emptyStore ? (
        <div className="mt-8 rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) shadow-e1">
          <EmptyState
            icon="parts"
            title="Your parts list is empty"
            text="Add the parts you keep in the store. Then print labels and start scanning."
            primary={
              <Button icon="plus" onClick={() => navigate("/parts/new")}>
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
        <>
          <div className="mt-6 grid gap-6">
            <div className={`grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 ${money ? "min-[1200px]:grid-cols-4" : "min-[1200px]:grid-cols-3"}`}>
              <Kpis data={data} waiting={waiting} parts={summary.data?.parts} />
            </div>

            {money ? (
              <div className="grid items-stretch gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_340px]">
                <ConsumptionCard data={data} params={params} onFilter={(key, value) => change({ [key]: value })} />
                <div className="grid gap-4 min-[1200px]:grid-rows-[1fr_auto]">
                  <StockHealthCard data={data} />
                  <StockCountTile />
                </div>
              </div>
            ) : null}

            <div className="grid items-stretch gap-4 min-[1200px]:grid-cols-2">
              {money ? null : <StockCountTile />}
              <RunsOutSoonest rows={data?.runsOutSoonest} />
              <QueryPanel
                title="Needs your approval"
                link={{ to: "/requests", label: "All requests" }}
                query={requests}
                count={waiting}
                skeletons={3}
                emptyText="No requests waiting"
                row={(r) => (
                  <RequestRow
                    key={r.id}
                    partName={r.partName}
                    mechanic={r.mechanic}
                    kind={r.kind}
                    when={formatRelative(r.createdAt)}
                    qty={r.qty}
                    status={statusOf(r)}
                    onApprove={() => decisions.approve(r.id)}
                    onDecline={() => setDeclining(r)}
                  />
                )}
              />
            </div>

            <MostUsedTable rows={data?.mostUsed} label={data?.period.label ?? ""} />
          </div>
        </>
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
