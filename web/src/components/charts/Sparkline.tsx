import type { ReactElement } from "react";
import { Line, LineChart, ResponsiveContainer } from "recharts";
import { CHART } from "./theme";

interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  highlight?: boolean;
}

// Decorative: the number next to it carries the meaning, so it is hidden from screen readers.
export function Sparkline({ values, width = 96, height = 32, highlight = true }: SparklineProps): ReactElement {
  const data = values.map((value, i) => ({ i, value }));
  return (
    <div aria-hidden="true" style={{ width, height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width, height }}>
        <LineChart data={data} accessibilityLayer={false} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <Line type="monotone" dataKey="value" stroke={highlight ? CHART.current : CHART.previous} strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
