import { useState, type ReactElement } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "./ChartTooltip";
import { formatINR, formatINRAxis } from "../../lib/format";
import { AXIS_PROPS, CHART } from "./theme";

export interface BarDatum {
  label: string;
  current: number;
  previous?: number;
}

interface BarSeriesChartProps {
  data: BarDatum[];
  currentLabel: string;
  previousLabel?: string;
  /** Tooltip values. Defaults to rupees. */
  format?: (n: number) => string;
  /** Axis ticks. Defaults to 1.2L style. */
  tick?: (n: number) => string;
  /** Pixels, or "fill" to take the height the card gives it (never under 280). */
  height?: number | "fill";
}

// The current period in red beside the previous one in grey.
export function BarSeriesChart({
  data,
  currentLabel,
  previousLabel = "Previous",
  format = formatINR,
  tick = formatINRAxis,
  height = 280,
}: BarSeriesChartProps): ReactElement {
  const compare = data.some((d) => d.previous !== undefined);
  const [hot, setHot] = useState<number | null>(null);
  const dim = (i: number): number => (hot === null || hot === i ? 1 : 0.5);
  const fill = height === "fill";
  const chart = (
    <ResponsiveContainer width="100%" height={fill ? "100%" : height} initialDimension={{ width: 600, height: fill ? 280 : height }}>
      <BarChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        barGap={4}
        onMouseMove={(state) => setHot(state.activeTooltipIndex === undefined ? null : Number(state.activeTooltipIndex))}
        onMouseLeave={() => setHot(null)}
      >
        <CartesianGrid vertical={false} stroke={CHART.grid} />
        <XAxis dataKey="label" {...AXIS_PROPS} />
        <YAxis {...AXIS_PROPS} tickFormatter={tick} tickCount={5} width={48} />
        <Tooltip cursor={{ fill: "rgb(15 23 42 / 0.04)" }} content={<ChartTooltip format={format} />} />
        {compare ? (
          <Bar dataKey="previous" name={previousLabel} fill={CHART.previous} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false}>
            {data.map((d, i) => (
              <Cell key={d.label} fillOpacity={dim(i)} />
            ))}
          </Bar>
        ) : null}
        <Bar dataKey="current" name={currentLabel} fill={CHART.current} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false}>
          {data.map((d, i) => (
            <Cell key={d.label} fillOpacity={dim(i)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
  return fill ? <div className="min-h-70 flex-1">{chart}</div> : chart;
}
