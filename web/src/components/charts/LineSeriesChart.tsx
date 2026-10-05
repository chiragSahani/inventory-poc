import type { ReactElement } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "./ChartTooltip";
import { formatNumber } from "../../lib/format";
import { AXIS_PROPS, CHART } from "./theme";

interface LineSeriesChartProps {
  data: { label: string; value: number }[];
  seriesLabel: string;
  /** A dashed line across the chart, e.g. the reorder point. */
  reference?: { value: number; label: string };
  format?: (n: number) => string;
  height?: number;
}

export function LineSeriesChart({ data, seriesLabel, reference, format = formatNumber, height = 240 }: LineSeriesChartProps): ReactElement {
  return (
    <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 600, height }}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={CHART.grid} />
        <XAxis dataKey="label" {...AXIS_PROPS} minTickGap={24} />
        <YAxis {...AXIS_PROPS} tickFormatter={format} width={44} />
        <Tooltip content={<ChartTooltip format={format} />} />
        {reference ? (
          <ReferenceLine y={reference.value} stroke={CHART.previous} strokeDasharray="4 4" label={{ value: reference.label, position: "insideTopRight", fontSize: 12, fill: CHART.axis }} />
        ) : null}
        <Line type="monotone" dataKey="value" name={seriesLabel} stroke={CHART.current} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
