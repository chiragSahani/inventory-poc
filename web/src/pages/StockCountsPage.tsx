import { useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/format";
import { useCountQueue } from "../hooks/useCountQueue";
import { CADENCE_WORDS, STATUS_LABEL, countsOptions, flushMessage, type CountRow, type CountStatus } from "../lib/stockCounts";
import { useToast } from "../components/Toast";
import { CreateCountDialog } from "../components/stockCount/CreateCountDialog";
import { Alert } from "../components/ui/Alert";
import { Badge, type BadgeTone } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { SkeletonRow } from "../components/ui/Skeleton";

const TONE: Record<CountStatus, BadgeTone> = { open: "info", review: "warning", approved: "success", cancelled: "neutral" };

const columns: Column<CountRow>[] = [
  {
    id: "name",
    header: "Count",
    rowHeader: true,
    cell: (c) => (
      <Link to={`/stock-counts/${encodeURIComponent(c.id)}`} className="t-callout font-semibold text-(--text-brand) no-underline hover:underline">
        {c.name}
      </Link>
    ),
  },
  { id: "status", header: "Status", cell: (c) => <Badge tone={TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge> },
  { id: "progress", header: "Counted", align: "right", cell: (c) => <span className="tabular t-callout">{`${c.countedCount} of ${c.lineCount}`}</span> },
  { id: "accuracy", header: "Accuracy", align: "right", cell: (c) => <span className="tabular t-callout">{c.accuracyPct === null ? "—" : `${c.accuracyPct}%`}</span> },
  { id: "when", header: "Started", cell: (c) => <span className="t-callout">{formatDate(c.createdAt)}</span> },
];

export function StockCountsPage(): ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const query = useQuery(countsOptions());
  const queue = useCountQueue((r) => toast(flushMessage(r)));
  const starting = queue.actions.filter((a) => a.kind === "create");
  const [creating, setCreating] = useState<{ abc?: "A" | "B" | "C" } | null>(null);
  const manage = auth.status === "signedIn" && (auth.user.role === "admin" || auth.user.role === "manager");
  const items = query.data?.items ?? [];
  const due = (query.data?.due ?? []).filter((d) => d.due);

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="m-0 t-title text-(--text-primary)">Stock count</h1>
          <p className="m-0 mt-1 t-body text-(--text-secondary)">Count what is on the shelf and fix the system where it differs.</p>
        </div>
        {manage ? (
          <Button icon="plus" onClick={() => setCreating({})}>
            New count
          </Button>
        ) : null}
      </header>

      {query.isError ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : null}

      {manage && due.length > 0 ? (
        <section aria-label="Counts that are due" className="mt-6 grid gap-2">
          {due.map((d) => (
            <div key={d.abc} className="flex flex-wrap items-center justify-between gap-3 rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) px-5 py-3">
              <p className="m-0 t-callout">
                <span className="font-semibold">{`Class ${d.abc} parts are due for a count.`}</span>{" "}
                <span className="text-(--text-secondary)">{`They are counted ${CADENCE_WORDS[d.abc]}. ${d.lastCountAt ? `Last counted ${formatDate(d.lastCountAt)}.` : "They have not been counted yet."}`}</span>
              </p>
              <Button variant="secondary" size="sm" aria-label={`Count class ${d.abc} parts`} onClick={() => setCreating({ abc: d.abc })}>
                Count them
              </Button>
            </div>
          ))}
        </section>
      ) : null}

      {starting.length > 0 ? (
        <div className="mt-6">
          <Alert
            bare
            tone="info"
            message={`${starting.length === 1 ? "1 count is" : `${starting.length} counts are`} waiting to start: ${starting.map((a) => a.label).join(", ")}. ${starting.length === 1 ? "It starts" : "They start"} when you are back online.`}
          />
        </div>
      ) : null}

      <Card as="section" aria-busy={query.isPending} aria-label="Counts" className="mt-6 overflow-hidden">
        {query.isPending ? (
          <ul className="m-0 list-none p-0" aria-hidden="true">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonRow key={i} />
            ))}
          </ul>
        ) : null}
        {query.data && items.length === 0 ? (
          <EmptyState
            icon="count"
            title="No counts yet"
            text={manage ? "Start with a quick spot check of 20 parts, or count a rack or a whole category." : "A manager starts a count. It shows here when there is one to do."}
            primary={manage ? <Button icon="plus" onClick={() => setCreating({})}>New count</Button> : null}
          />
        ) : null}
        {items.length > 0 ? <DataTable cards caption="Stock counts" columns={columns} rows={items} rowKey={(c) => c.id} onRowClick={(c) => void navigate(`/stock-counts/${encodeURIComponent(c.id)}`)} /> : null}
      </Card>

      <CreateCountDialog open={creating !== null} abc={creating?.abc} onClose={() => setCreating(null)} onQueue={queue.enqueue} />
    </main>
  );
}
