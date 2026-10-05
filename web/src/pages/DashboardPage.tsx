import { Suspense, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useUrlParams } from "../hooks/useUrlParams";
import { useAuth } from "../lib/auth";
import { pendingRequestsOptions, summaryOptions, type PendingRequest } from "../lib/dashboard";
import { PERIOD_OPTIONS, dashboardOptions, type Dashboard, type DashboardParams, type PeriodKey } from "../lib/insights";
import { ageOf, countOf, timeAgo } from "../lib/format";
import { useDecisions, type LocalStatus } from "../hooks/useDecisions";
import { formatCompactInr } from "../components/charts/format";
import { DonutChart, MiniBars, Sparkline } from "../components/charts/lazy";
import type { Slice } from "../components/charts/DonutChart";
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
import { DeltaPill } from "../components/ui/DeltaPill";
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

function Kpis({ data, waiting }: { data: Dashboard | undefined; waiting: number }): ReactElement {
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
  const reorder = kpis.toReorder;
  const ring: Slice[] = [
    { name: "Out of stock", value: reorder.out, tone: "danger" },
    { name: "Low", value: reorder.low, tone: "warning" },
    { name: "Nothing to reorder", value: reorder.out + reorder.low === 0 ? 1 : 0, tone: "neutral" },
  ];  return (
    <>
      <KpiCard
        label="Stock value"
        icon="parts"
        href="/parts"
        value={formatCompactInr(kpis.stockValue.value)}
        note={<DeltaPill pct={kpis.stockValue.deltaPct} against={period.previousLabel} />}
        chart={
          <Suspense fallback={null}>
            <Sparkline values={kpis.stockValue.spark} />
          </Suspense>
        }
      />
      <KpiCard
        label="Parts to reorder"
        icon="lowStock"
        href="/low-stock"
        value={String(reorder.count)}
        note={<span className="t-subhead text-(--text-secondary)">{`${reorder.out} out of stock · ${reorder.low} low`}</span>}
        chart={
          <Suspense fallback={null}>
            <DonutChart
              size={56}
              tooltip={false}
              slices={ring.filter((r) => r.value > 0)}
            />
          </Suspense>
        }
      />
      <KpiCard
        label="Requests waiting"
        icon="requests"
        href="/requests"
        value={String(waiting)}
        note={
          <span className="t-subhead text-(--text-secondary)">
            {waiting > 0 && kpis.requests.oldestAt ? `Oldest is ${ageOf(kpis.requests.oldestAt)} old` : "Nothing to approve"}
          </span>
        }
      />
      <KpiCard
        label={`Consumption ${period.label.toLowerCase()}`}
        icon="chart"
        href="/parts"
        value={formatCompactInr(kpis.consumption.value)}
        note={<DeltaPill pct={kpis.consumption.deltaPct} against={period.previousLabel} />}
        chart={
          <Suspense fallback={null}>
            <MiniBars values={kpis.consumption.bars.map((b) => b.value)} />
          </Suspense>
        }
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
            <span className="grid size-(--control-sm) shrink-0 place-items-center rounded-full bg-(--bg-muted) t-subhead tabular">{i + 1}</span>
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

  return (
    <main id="main" tabIndex={-1} aria-busy={dash.isPending} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 t-title text-(--text-primary)">Dashboard</h1>
          {summary.data ? (
            <p className="m-0 mt-1 t-body text-(--text-secondary)">{subtitle(user.name.split(" ")[0] ?? user.name, waiting)}</p>
          ) : (
            <Skeleton className="mt-2 h-5 w-72 max-w-full" />
          )}
        </div>
        <Select
          label="Period"
          className="[&>label]:sr-only min-w-40"
          value={params.period}
          options={PERIOD_OPTIONS}
          onChange={(p) => change({ period: p === "month" ? null : p })}
        />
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
          <div className="mt-6 grid gap-4">
            <div className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-4">
              <Kpis data={data} waiting={waiting} />
            </div>

            <div className="grid items-stretch gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_340px]">
              <ConsumptionCard data={data} params={params} onFilter={(key, value) => change({ [key]: value })} />
              <div className="grid gap-4 min-[1200px]:grid-rows-[1fr_auto]">
                <StockHealthCard data={data} />
                <StockCountTile />
              </div>
            </div>

            <div className="grid items-stretch gap-4 min-[1200px]:grid-cols-2">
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
                    when={timeAgo(r.createdAt)}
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
