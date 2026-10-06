import { useState, type ReactElement } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useUrlParams } from "../hooks/useUrlParams";
import { FILE_LABEL, fetchReportFile, formatCell, reportOptions, reportsOptions, type Cell, type ExportFormat, type ReportParams, type ReportTable } from "../lib/reports";
import { ReportChart } from "../components/reports/ReportChart";
import { ReportControls } from "../components/reports/ReportControls";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { EmptyState } from "../components/ui/EmptyState";
import { Icon } from "../components/ui/Icon";
import { Skeleton } from "../components/ui/Skeleton";

const MAIN = "mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-8 min-[900px]:pt-8";
const KEYS = ["period", "from", "to", "by", "category", "cls", "type", "sku"];
interface Row {
  cells: Record<string, Cell>;
  total: boolean;
}

function Back(): ReactElement {
  return (
    <Link to="/reports" className="inline-flex min-h-(--control-md) items-center gap-1 t-body-medium text-(--text-brand) no-underline">
      <Icon name="arrowLeft" size={16} />
      Reports
    </Link>
  );
}

function columnsOf(table: ReportTable): Column<Row>[] {
  const namer = table.columns.some((c) => c.key === "name") ? "name" : table.columns[0].key;
  return table.columns.map((c) => ({
    id: c.key,
    header: c.label,
    rowHeader: c.key === namer,
    align: c.type === "text" ? "left" : "right",
    cell: (r) => <span className={`${c.type === "text" ? "" : "tabular"} ${r.total ? "font-semibold" : ""}`}>{r.total && (r.cells[c.key] ?? null) === null ? "" : formatCell(r.cells[c.key] ?? null, c.type)}</span>,
  }));
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

export function ReportPage(): ReactElement {
  const { id = "" } = useParams();
  const [search, change] = useUrlParams();
  const [problem, setProblem] = useState<string | null>(null);
  const params: ReportParams = Object.fromEntries(KEYS.map((k) => [k, search.get(k) ?? ""]));
  const custom = params.period === "custom";
  const ready = !custom || (params.from !== "" && params.to !== "" && params.from <= params.to);
  const info = useQuery(reportsOptions()).data?.find((r) => r.id === id);
  const report = useQuery(reportOptions(id, params, ready));
  const table = report.data;

  const file = useMutation<void, Error, ExportFormat>({
    mutationFn: async (format) => {
      const blob = await fetchReportFile(id, params, format);
      download(blob, `${id}.${format}`);
    },
    onMutate: () => setProblem(null),
    onError: (e) => setProblem(e.message),
  });

  const unknown = report.isError && /doesn.t exist/i.test(report.error.message);
  const rows: Row[] = table ? [...table.rows.map((cells) => ({ cells, total: false })), ...(table.totals ? [{ cells: table.totals, total: true }] : [])] : [];
  const showing = table?.rows.length ?? 0;

  return (
    <main id="main" tabIndex={-1} aria-busy={report.isFetching} className={MAIN}>
      <Back />
      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="m-0 t-h1 text-(--text-primary)">{table?.title ?? info?.title ?? "Report"}</h1>
          <p className="m-0 mt-1 t-small text-(--text-secondary)">{table?.period ? `${table.period.label}. ` : ""}{info?.about}</p>
        </div>
        <div role="group" aria-label="Download this report" className="flex flex-wrap gap-2">
          {(["xlsx", "pdf", "csv"] as const).map((f) => (
            <Button key={f} variant="secondary" icon="download" disabled={!table || !ready} loading={file.isPending && file.variables === f} onClick={() => file.mutate(f)}>
              {FILE_LABEL[f]}
            </Button>
          ))}
        </div>
      </header>

      {info ? (
        <Card className="mt-6 p-4 has-[>div:empty]:hidden">
          <ReportControls info={info} params={params} onChange={change} />
        </Card>
      ) : null}

      {problem ? <div className="mt-4 rounded-(--radius-xl) bg-(--bg-surface)"><Alert bare message={problem} /></div> : null}
      {custom && !ready ? <p className="m-0 mt-4 t-body text-(--text-secondary)">Pick the first and last date. The first can't come after the last.</p> : null}
      {report.isError ? (
        <div className="mt-6 rounded-(--radius-xl) bg-(--bg-surface)">
          <Alert bare message={unknown ? "We can't find that report." : report.error.message} onRetry={unknown ? undefined : () => void report.refetch()} />
        </div>
      ) : null}

      {ready && !report.isError ? (
        <>
          <section aria-label="Key figures" className="mt-6 grid gap-3 min-[600px]:grid-cols-3">
            {table
              ? table.facts.map((f) => (
                  <Card key={f.label} className="p-5">
                    <p className="m-0 t-small-medium text-(--text-secondary)">{f.label}</p>
                    <p className="m-0 mt-2 t-display tabular">{formatCell(f.value, f.type)}</p>
                    {f.note ? <p className="m-0 mt-1 t-caption text-(--text-tertiary)">{f.note}</p> : null}
                  </Card>
                ))
              : [0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}
          </section>

          <div className="mt-4">
            <ReportChart chart={table?.chart} loading={!table} />
          </div>

          <Card as="section" aria-label="Report detail" aria-busy={!table} className="mt-4 overflow-hidden">
            {!table ? <Skeleton className="m-4 h-48" /> : null}
            {table && table.rows.length === 0 ? <EmptyState icon="chart" title="Nothing to show" text="Nothing matches these dates and filters. Try a wider period." /> : null}
            {table && table.rows.length > 0 ? <DataTable cards caption={table.title} columns={columnsOf(table)} rows={rows} rowKey={(r) => String(rows.indexOf(r))} rowClass={(r) => (r.total ? "bg-(--bg-sunken)" : "")} /> : null}
            {table && table.total > showing ? (
              <p className="m-0 border-t border-(--border-subtle) px-4 py-3 t-caption text-(--text-secondary)">{`Showing the first ${showing} of ${table.total} rows. The downloaded file has all of them.`}</p>
            ) : null}
          </Card>
        </>
      ) : null}
    </main>
  );
}
