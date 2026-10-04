import { useId, type ReactElement, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatNumber } from "../../lib/format";
import { Card } from "./Card";
import { Icon } from "./Icon";

interface PanelProps {
  title: string;
  count?: number;
  link?: { to: string; label: string };
  /** One-line message shown instead of rows when there are none. */
  emptyText?: string;
  busy?: boolean;
  /** Replaces the rows, e.g. an inline error with a Retry action. */
  alert?: ReactNode;
  /** Free content in place of the row list, e.g. a preview or a form. */
  content?: ReactNode;
  /** A summary line under the rows. */
  footer?: ReactNode;
  children?: ReactNode;
}

export function Panel({ title, count, link, emptyText, busy, alert, content, footer, children }: PanelProps): ReactElement {
  const id = useId();
  const list = (
    <ul className="m-0 mt-1 list-none divide-y divide-(--border-subtle) border-t border-(--border-subtle) p-0">
      {children}
    </ul>
  );
  const message = <p className="m-0 px-5 pt-1 pb-6 t-callout text-(--text-secondary)">{emptyText}</p>;
  const body = alert ?? content ?? (emptyText ? message : list);
  return (
    <Card as="section" aria-labelledby={id} aria-busy={busy}>
      <header className="flex min-h-(--control-md) items-center justify-between gap-3 px-5 pt-3">
        <div className="flex items-center gap-2">
          <h2 id={id} className="m-0 t-panel text-(--text-primary)">
            {title}
          </h2>
          {count === undefined ? null : (
            <span className="rounded-full bg-(--bg-muted) px-2 t-footnote font-semibold tabular text-(--text-primary)">
              {formatNumber(count)}
            </span>
          )}
        </div>
        {link ? (
          <Link
            to={link.to}
            className="inline-flex min-h-(--control-md) items-center gap-1 t-callout font-semibold text-(--text-brand) no-underline"
          >
            {link.label}
            <Icon name="arrowRight" size={16} />
          </Link>
        ) : null}
      </header>
      {body}
      {footer ? (
        <div className="border-t border-(--border-subtle) px-5 py-3 t-subhead text-(--text-secondary)">{footer}</div>
      ) : null}
    </Card>
  );
}

export const rowClass = "flex min-h-(--row-min) flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3";
