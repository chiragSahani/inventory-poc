import { useId, useState, type ReactElement, type ReactNode } from "react";
import { Button } from "../ui/Button";
import { Card, cardHeaderClass } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";

export interface ChartTable {
  columns: string[];
  rows: (string | number)[][];
}

interface ChartCardProps {
  title: string;
  /** One sentence a screen reader gets in place of the picture: "Issued ₹1.2L in July, up 12%". */
  summary: string;
  table: ChartTable;
  /** Filter chips and the like, on the right of the title. */
  actions?: ReactNode;
  loading?: boolean;
  height?: number;
  footer?: ReactNode;
  children: ReactNode;
}

export function ChartSkeleton({ height = 280 }: { height?: number }): ReactElement {
  return (
    <div aria-hidden="true" className="flex items-end gap-3" style={{ height }}>
      {[55, 80, 40, 90, 65, 30, 75, 50].map((h, i) => (
        <Skeleton key={i} className="flex-1" style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}

function DataTable({ table, visible }: { table: ChartTable; visible: boolean }): ReactElement {
  return (
    <div className={visible ? "-mx-4 mt-2 overflow-x-auto" : "sr-only"}>
      <table className="w-full border-collapse t-body">
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={c} scope="col" className={`h-9 whitespace-nowrap border-y border-(--border-subtle) bg-(--bg-canvas) px-4 t-caption-medium text-(--text-secondary) ${i === 0 ? "text-left" : "text-right"}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={String(row[0])}>
              {row.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="h-11 border-b border-(--border-subtle) px-4 text-left font-normal">
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="h-11 border-b border-(--border-subtle) px-4 text-right tabular">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A card around a chart: title, optional filters, the chart (or its data as a table), and a text summary.
// The data table is always in the page for screen readers; "View as table" shows it to everyone.
export function ChartCard({ title, summary, table, actions, loading = false, height = 280, footer, children }: ChartCardProps): ReactElement {
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  return (
    <Card as="section" aria-labelledby={id} aria-busy={loading} className="flex h-full flex-col">
      <header className={`${cardHeaderClass} flex-wrap`}>
        <h2 id={id} className="m-0 t-h3 text-(--text-primary)">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <Button variant="ghost" size="sm" icon={asTable ? "chart" : "table"} aria-pressed={asTable} className="-mr-3" onClick={() => setAsTable((v) => !v)}>
            {asTable ? "View as chart" : "View as table"}
          </Button>
        </div>
      </header>
      <div className="flex flex-1 flex-col px-4 pt-2 pb-4">
        {loading ? <ChartSkeleton height={height} /> : null}
        {!loading && !asTable ? (
          <div role="group" aria-label={`${title}. ${summary}`} className="flex flex-1 flex-col">
            {children}
          </div>
        ) : null}
        {!loading ? <DataTable table={table} visible={asTable} /> : null}
      </div>
      {footer ? <div className="mt-auto border-t border-(--border-subtle) px-4 py-3 t-caption text-(--text-tertiary)">{footer}</div> : null}
    </Card>
  );
}
