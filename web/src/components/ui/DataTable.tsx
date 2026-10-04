import type { ReactElement, ReactNode } from "react";

export interface Column<T> {
  id: string;
  header: ReactNode;
  /** Text for a header that has no visible text (a checkbox or actions column). */
  srHeader?: string;
  align?: "left" | "right";
  /** The cell that names the row, so each row is read as "Brake pad set, front: ...". */
  rowHeader?: boolean;
  sort?: "ascending" | "descending";
  cell: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowClass?: (row: T) => string;
}

const align = (a: Column<unknown>["align"]): string => (a === "right" ? "text-right" : "text-left");

export function DataTable<T>({ caption, columns, rows, rowKey, rowClass }: DataTableProps<T>): ReactElement {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.id}
                scope="col"
                aria-sort={c.sort}
                className={`whitespace-nowrap border-b border-(--border-subtle) bg-(--bg-canvas) px-4 py-3 t-subhead font-medium text-(--text-secondary) ${align(c.align)}`}
              >
                {c.srHeader ? <span className="sr-only">{c.srHeader}</span> : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={`min-h-(--row-min) border-b border-(--border-subtle) last:border-b-0 ${rowClass?.(row) ?? ""}`}>
              {columns.map((c) => {
                const Cell = c.rowHeader ? "th" : "td";
                return (
                  <Cell
                    key={c.id}
                    scope={c.rowHeader ? "row" : undefined}
                    className={`h-(--row-min) px-4 py-3 align-middle font-normal ${align(c.align)}`}
                  >
                    {c.cell(row)}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
