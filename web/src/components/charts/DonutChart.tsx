import type { ReactElement, ReactNode } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { ChartTooltip } from "./ChartTooltip";
import { formatINR } from "../../lib/format";
import { CHART, type SliceTone } from "./theme";

export interface Slice {
  name: string;
  value: number;
  tone: SliceTone;
}

interface DonutChartProps {
  slices: Slice[];
  format?: (n: number) => string;
  size?: number;
  /** Shown in the middle of the ring. */
  centre?: ReactNode;
  /** Hover and focus values. Off for a small ring beside a number. */
  tooltip?: boolean;
}

export function DonutChart({ slices, format = formatINR, size = 176, centre, tooltip = true }: DonutChartProps): ReactElement {
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: size, height: size }}>
        <PieChart accessibilityLayer={tooltip}>
          {tooltip ? <Tooltip content={<ChartTooltip format={format} />} /> : null}
          <Pie data={slices} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false}>
            {slices.map((s) => (
              <Cell key={s.name} fill={CHART[s.tone]} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      {centre ? <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">{centre}</div> : null}
    </div>
  );
}
