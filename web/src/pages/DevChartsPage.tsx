import { Suspense, type ReactElement } from "react";
import { ChartCard, ChartSkeleton } from "../components/charts/ChartCard";
import { formatCompactInr, formatInr } from "../components/charts/format";
import { BarSeriesChart, DonutChart, LineSeriesChart, Sparkline } from "../components/charts/lazy";
import type { Slice } from "../components/charts/DonutChart";
import { Card } from "../components/ui/Card";

// Development only (App.tsx mounts it behind import.meta.env.DEV): sample data to look at the chart wrappers.
const BARS = [
  { label: "Brakes", current: 182000, previous: 150000 },
  { label: "Filters", current: 96000, previous: 110000 },
  { label: "Belts", current: 54000, previous: 61000 },
  { label: "Bearings", current: 128000, previous: 90000 },
  { label: "Hydraulics", current: 74000, previous: 70000 },
  { label: "Fluids", current: 41000, previous: 52000 },
];
const SLICES: Slice[] = [
  { name: "In stock", value: 1240000, tone: "success" },
  { name: "Low", value: 310000, tone: "warning" },
  { name: "Out of stock", value: 0, tone: "danger" },
  { name: "Not moving", value: 180000, tone: "neutral" },
];
const LEVEL = Array.from({ length: 30 }, (_, i) => ({ label: `${i + 1} Sep`, value: Math.max(0, Math.round(60 - i * 1.6 + Math.sin(i / 2) * 6)) }));

export function DevChartsPage(): ReactElement {
  const total = SLICES.reduce((s, x) => s + x.value, 0);
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8">
      <h1 className="m-0 t-title text-(--text-primary)">Chart preview</h1>
      <p className="m-0 mt-1 t-body text-(--text-secondary)">Development only. Sample numbers for the chart wrappers.</p>
      <div className="mt-6 grid gap-4 min-[900px]:grid-cols-[1fr_340px]">
        <ChartCard
          title="Consumption by category"
          summary="Brakes lead with ₹1,82,000 issued, up 21% on last month."
          table={{ columns: ["Category", "This month", "Last month"], rows: BARS.map((b) => [b.label, formatInr(b.current), formatInr(b.previous)]) }}
          footer="Issued value of parts, by category"
        >
          <Suspense fallback={<ChartSkeleton />}>
            <BarSeriesChart data={BARS} currentLabel="This month" previousLabel="Last month" />
          </Suspense>
          <ul className="m-0 mt-3 flex list-none gap-4 p-0 t-footnote text-(--text-secondary)">
            <li className="flex items-center gap-2"><span aria-hidden="true" className="size-2 rounded-full bg-(--action-primary)" />This month</li>
            <li className="flex items-center gap-2"><span aria-hidden="true" className="size-2 rounded-full bg-(--chart-previous)" />Last month</li>
          </ul>
        </ChartCard>
        <Card as="section" aria-labelledby="health" className="p-5">
          <h2 id="health" className="m-0 t-panel">Stock health</h2>
          <div className="mt-4 flex justify-center">
            <Suspense fallback={<ChartSkeleton height={176} />}>
              <DonutChart slices={SLICES} centre={<span><span className="t-numeral block">{formatCompactInr(total)}</span><span className="t-footnote text-(--text-secondary)">in stock</span></span>} />
            </Suspense>
          </div>
          <ul className="m-0 mt-4 list-none p-0">
            {SLICES.map((s) => (
              <li key={s.name} className="flex items-center justify-between border-t border-(--border-subtle) py-2 t-callout">
                <span>{s.name}</span>
                <span className="tabular text-(--text-secondary)">{formatInr(s.value)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 min-[900px]:grid-cols-2">
        <ChartCard
          title="Fan belt: stock level"
          summary="Stock fell from 60 to 14 in 30 days and crossed the reorder point of 20 on 24 Sep."
          table={{ columns: ["Day", "On hand"], rows: LEVEL.map((l) => [l.label, l.value]) }}
          height={240}
        >
          <Suspense fallback={<ChartSkeleton height={240} />}>
            <LineSeriesChart data={LEVEL} seriesLabel="On hand" reference={{ value: 20, label: "Reorder at 20" }} />
          </Suspense>
        </ChartCard>
        <Card className="flex items-center justify-between gap-4 p-5">
          <div>
            <p className="m-0 t-subhead text-(--text-secondary)">Stock value</p>
            <p className="m-0 mt-1 t-stat">₹17.4L</p>
            <p className="m-0 mt-1 t-subhead text-(--success-fg)">↑ 12% vs last month</p>
          </div>
          <Suspense fallback={null}>
            <Sparkline values={[12, 14, 13, 15, 17, 16, 19, 21]} width={120} height={48} />
          </Suspense>
        </Card>
      </div>
    </main>
  );
}
