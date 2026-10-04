import type { ReactElement, ReactNode } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { Icon } from "./Icon";

export interface Column<T> {
  id: string;
  header: ReactNode;
  /** Text for a header that has no visible text (a checkbox or actions column). */
  srHeader?: string;
  align?: "left" | "right";
  /** The cell that names the row, so each row is read as "Brake pad set, front: ...". */
  rowHeader?: boolean;
  sort?: "ascending" | "descending";
  /** Makes the header a button that asks for this column to be sorted. */
  onSort?: () => void;
  cell: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowClass?: (row: T) => string;
  /** A click on the row away from its controls. Keyboard users use the link in the row instead. */
  onRowClick?: (row: T) => void;
  /** Below 900px, show each row as a card instead of a wide table. */
  cards?: boolean;
}

const isControl = (target: EventTarget): boolean =>
  target instanceof Element && target.closest("a, button, input, label, select, textarea, [role='menu']") !== null;

function HeaderCell<T>({ column }: { column: Column<T> }): ReactElement {
  if (!column.onSort) return <>{column.header}</>;
  const icon = column.sort === "descending" ? "arrowDown" : "arrowUp";
  return (
    <button
      type="button"
      onClick={column.onSort}
      className={`inline-flex min-h-(--control-sm) cursor-pointer items-center gap-1 rounded-(--radius-md) border-0 bg-transparent px-1 font-[inherit] t-subhead font-medium text-(--text-secondary) hover:text-(--text-primary) ${column.align === "right" ? "-mr-1 flex-row-reverse" : "-ml-1"}`}
    >
      {column.header}
      <Icon name={icon} size={14} className={column.sort ? "" : "opacity-0"} />
    </button>
  );
}

const align = (a: Column<unknown>["align"]): string => (a === "right" ? "text-right" : "text-left");

// Each row as a card: the checkbox and the naming cell on top, labelled values below, actions last.
function Cards<T>({ caption, columns, rows, rowKey, rowClass }: DataTableProps<T>): ReactElement {
  const top = columns.filter((c) => c.rowHeader || c.id === "select");
  const rest = columns.filter((c) => !top.includes(c));
  const labelled = rest.filter((c) => !c.srHeader);
  const actions = rest.filter((c) => c.srHeader);
  return (
    <ul aria-label={caption} className="m-0 list-none divide-y divide-(--border-subtle) p-0">
      {rows.map((row) => (
        <li key={rowKey(row)} className={`grid gap-3 p-4 ${rowClass?.(row) ?? ""}`}>
          <div className="flex items-start gap-2">
            {top.map((c) => (
              <div key={c.id} className={c.rowHeader ? "min-w-0 flex-1 self-center" : "-m-2"}>
                {c.cell(row)}
              </div>
            ))}
          </div>
          {labelled.length > 0 ? (
            <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
              {labelled.map((c) => (
                <div key={c.id} className="min-w-0">
                  <dt className="t-footnote text-(--text-secondary)">{c.header}</dt>
                  <dd className="m-0 mt-1 t-callout text-(--text-primary)">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {actions.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2">
              {c.cell(row)}
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}

export function DataTable<T>(props: DataTableProps<T>): ReactElement {
  const { caption, columns, rows, rowKey, rowClass, onRowClick, cards = false } = props;
  const wide = useMediaQuery("(min-width: 900px)");
  if (cards && !wide) return <Cards {...props} />;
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
                {c.srHeader ? <span className="sr-only">{c.srHeader}</span> : <HeaderCell column={c} />}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? (e) => !isControl(e.target) && onRowClick(row) : undefined}
              className={`min-h-(--row-min) border-b border-(--border-subtle) last:border-b-0 ${onRowClick ? "cursor-pointer hover:bg-(--bg-hover)" : ""} ${rowClass?.(row) ?? ""}`}
            >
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
