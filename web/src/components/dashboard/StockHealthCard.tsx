import { Suspense, type ReactElement } from "react";
import { Link } from "react-router-dom";
import type { Dashboard, HealthKey } from "../../lib/insights";
import { ChartSkeleton } from "../charts/ChartCard";
import { formatCompactInr, formatInr, formatPercent } from "../charts/format";
import { DonutChart } from "../charts/lazy";
import type { Slice } from "../charts/DonutChart";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { Skeleton } from "../ui/Skeleton";

const ROWS: { key: HealthKey; label: string; tone: Slice["tone"]; dot: string }[] = [
  { key: "inStock", label: "In stock", tone: "success", dot: "bg-(--success-fg)" },
  { key: "low", label: "Low", tone: "warning", dot: "bg-(--warning-fg)" },
  { key: "out", label: "Out of stock", tone: "danger", dot: "bg-(--danger-fg)" },
  { key: "notMoving", label: "Not moving", tone: "neutral", dot: "bg-(--chart-previous)" },
];

export function StockHealthCard({ data }: { data: Dashboard | undefined }): ReactElement {
  const total = data ? ROWS.reduce((s, r) => s + data.health[r.key].value, 0) : 0;
  const slices: Slice[] = data ? ROWS.map((r) => ({ name: r.label, value: data.health[r.key].value, tone: r.tone })) : [];
  return (
    <Card as="section" aria-labelledby="health-title" aria-busy={!data} className="flex h-full flex-col">
      <h2 id="health-title" className="m-0 px-5 pt-4 t-panel text-(--text-primary)">
        Stock health
      </h2>
      <div className="flex justify-center px-5 pt-4">
        {data ? (
          <Suspense fallback={<ChartSkeleton height={176} />}>
            <DonutChart
              slices={slices.filter((s) => s.value > 0)}
              centre={
                <span>
                  <span className="t-numeral block">{formatCompactInr(total)}</span>
                  <span className="t-footnote text-(--text-secondary)">stock value</span>
                </span>
              }
            />
          </Suspense>
        ) : (
          <Skeleton className="size-44 rounded-full" />
        )}
      </div>
      <ul className="m-0 mt-4 list-none px-5 p-0">
        {ROWS.map((r) => {
          const h = data?.health[r.key];
          return (
            <li key={r.key} className="flex items-center justify-between gap-3 border-t border-(--border-subtle) py-2 t-callout first:border-t-0">
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-2 rounded-full ${r.dot}`} />
                {r.label}
              </span>
              <span className="text-right tabular text-(--text-secondary)">
                {h ? `${h.parts} ${h.parts === 1 ? "part" : "parts"} · ${formatInr(h.value)}${total > 0 && h.value > 0 ? ` · ${formatPercent((h.value / total) * 100)}` : ""}` : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <Link
        to="/low-stock"
        className="mt-auto flex min-h-(--control-md) items-center justify-between border-t border-(--border-subtle) px-5 t-callout font-semibold text-(--text-brand) no-underline"
      >
        See details
        <Icon name="chevronRight" size={16} />
      </Link>
    </Card>
  );
}
