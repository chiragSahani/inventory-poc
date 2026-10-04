import type { ReactElement } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "./ChartTooltip";
import { formatCompactInr, formatInr } from "./format";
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
  height?: number;
}

// The current period in red beside the previous one in grey.
export function BarSeriesChart({
  data,
  currentLabel,
  previousLabel = "Previous",
  format = formatInr,
  tick = formatCompactInr,
  height = 280,
}: BarSeriesChartProps): ReactElement {
  const compare = data.some((d) => d.previous !== undefined);
  return (
    <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 600, height }}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={4}>
        <CartesianGrid vertical={false} stroke={CHART.grid} />
        <XAxis dataKey="label" {...AXIS_PROPS} />
        <YAxis {...AXIS_PROPS} tickFormatter={tick} width={56} />
        <Tooltip cursor={{ fill: "rgb(15 23 42 / 0.04)" }} content={<ChartTooltip format={format} />} />
        {compare ? <Bar dataKey="previous" name={previousLabel} fill={CHART.previous} radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} /> : null}
        <Bar dataKey="current" name={currentLabel} fill={CHART.current} radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
