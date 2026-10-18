import { Suspense, useState, type ReactElement } from "react";
import type { Dashboard, DashboardParams } from "../../lib/insights";
import { ChartCard, ChartSkeleton } from "../charts/ChartCard";
import { formatINR, formatINRAxis } from "../../lib/format";
import { BarSeriesChart } from "../charts/lazy";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { Icon } from "../ui/Icon";
import { Select } from "../ui/Select";

type FilterKey = "category" | "mechanic" | "machine";

interface ConsumptionCardProps {
  data: Dashboard | undefined;
  params: DashboardParams;
  onFilter: (key: FilterKey, value: string) => void;
}

const FILTERS: { key: FilterKey; label: string; all: string; list: "categories" | "mechanics" | "machines" }[] = [
  { key: "category", label: "Category", all: "All categories", list: "categories" },
  { key: "mechanic", label: "Department", all: "All departments", list: "mechanics" },
  { key: "machine", label: "Machine or job", all: "All machines", list: "machines" },
];

function summaryOf(d: Dashboard): string {
  const top = d.byCategory?.[0];
  const total = d.kpis.consumption;
  if (!top || !total) return "Nothing was issued in this period.";
  return `${top.category} led with ${formatINR(top.current)} issued ${d.period.label.toLowerCase()}. Total ${formatINR(total.value)}, against ${formatINR(total.previous)} ${d.period.previousLabel}.`;
}

// Value issued by category: this period in red, the same stretch before in grey. Filters narrow it.
export function ConsumptionCard({ data, params, onFilter }: ConsumptionCardProps): ReactElement {
  const [open, setOpen] = useState(false);
  const options = (list: "categories" | "mechanics" | "machines"): { value: string; label: string }[] =>
    (data?.filters[list] ?? []).map((v) => ({ value: v, label: v }));
  const active = FILTERS.filter((f) => params[f.key]);

  const actions = (
    <>
      {active.map((f) => (
        <button
          key={f.key}
          type="button"
          onClick={() => onFilter(f.key, "")}
          aria-label={`Remove filter ${f.label}: ${params[f.key]}`}
          className="inline-flex min-h-(--control-sm) items-center gap-1 rounded-full border border-(--border-default) bg-(--bg-surface) px-3 font-[inherit] t-caption text-(--text-primary) hover:bg-(--bg-hover)"
        >
          {params[f.key]}
          <Icon name="close" size={14} />
        </button>
      ))}
      <Button variant="secondary" size="sm" icon="sliders" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Filter
      </Button>
    </>
  );

  const rows = data?.byCategory ?? [];
  return (
    <ChartCard
      title="Consumption by category"
      summary={data ? summaryOf(data) : "Loading"}
      table={{ columns: ["Category", data?.period.label ?? "This period", data ? capital(data.period.previousLabel) : "Before"], rows: rows.map((r) => [r.category, formatINR(r.current), formatINR(r.previous)]) }}
      actions={actions}
      loading={!data}
      footer={data ? `Value of parts issued, by category. ${data.period.label} against ${data.period.previousLabel}.` : undefined}
    >
      {open ? (
        <div className="mb-4 grid gap-3 rounded-(--radius-lg) bg-(--bg-canvas) p-3 min-[600px]:grid-cols-3">
          {FILTERS.map((f) => (
            <Select key={f.key} label={f.label} value={params[f.key]} placeholder={f.all} options={options(f.list)} onChange={(v) => onFilter(f.key, v)} />
          ))}
        </div>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState icon="chart" title="Nothing issued yet" text="Once parts are issued, you'll see where the money goes, by category." />
      ) : (
        <>
          <ul className="m-0 mb-2 flex list-none justify-end gap-4 p-0 t-caption text-(--text-secondary)">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2 rounded-xs bg-(--action-primary)" />
              {data?.period.label}
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2 rounded-xs bg-(--chart-previous)" />
              {data ? capital(data.period.previousLabel) : ""}
            </li>
          </ul>
          <Suspense fallback={<ChartSkeleton />}>
            <BarSeriesChart data={rows.map((r) => ({ label: r.category, current: r.current, previous: r.previous }))} currentLabel={data?.period.label ?? "This period"} previousLabel={data ? capital(data.period.previousLabel) : "Before"} tick={formatINRAxis} height="fill" />
          </Suspense>
        </>
      )}
    </ChartCard>
  );
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
