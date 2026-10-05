import { Suspense, type ReactElement } from "react";
import { formatCompactInr, formatCount, formatInr, formatPercent } from "../charts/format";
import { ChartCard, ChartSkeleton } from "../charts/ChartCard";
import { BarSeriesChart } from "../charts/lazy";
import type { ReportTable } from "../../lib/reports";

type Chart = NonNullable<ReportTable["chart"]>;

const FORMAT: Record<Chart["unit"], { full: (n: number) => string; tick: (n: number) => string }> = {
  money: { full: formatInr, tick: formatCompactInr },
  int: { full: formatCount, tick: formatCount },
  pct: { full: formatPercent, tick: formatPercent },
};

// Every report's chart is a bar chart of one number against a name. The table below it is the full detail.
export function ReportChart({ chart, loading }: { chart: Chart | undefined; loading: boolean }): ReactElement | null {
  if (!loading && (!chart || chart.points.length === 0)) return null;
  const fmt = FORMAT[chart?.unit ?? "money"];
  const points = chart?.points ?? [];
  const top = points[0];
  return (
    <ChartCard
      title={chart?.title ?? "Loading"}
      summary={top ? `${top.label} is the largest at ${fmt.full(top.value)}. ${points.length} in all.` : "Loading"}
      table={{ columns: ["Name", "Value"], rows: points.map((p) => [p.label, fmt.full(p.value)]) }}
      loading={loading && !chart}
    >
      <Suspense fallback={<ChartSkeleton />}>
        <BarSeriesChart data={points.map((p) => ({ label: p.label, current: p.value }))} currentLabel={chart?.title ?? ""} format={fmt.full} tick={fmt.tick} height={240} />
      </Suspense>
    </ChartCard>
  );
}
