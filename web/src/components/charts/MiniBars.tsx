import type { ReactElement } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer } from "recharts";
import { CHART } from "./theme";

interface MiniBarsProps {
  values: number[];
  width?: number;
  height?: number;
}

// Small bars with no axes, the last one in red. Decorative: the number beside it says it in words.
export function MiniBars({ values, width = 96, height = 40 }: MiniBarsProps): ReactElement {
  const data = values.map((value, i) => ({ i, value }));
  return (
    <div aria-hidden="true" style={{ width, height }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width, height }}>
        <BarChart data={data} accessibilityLayer={false} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <Bar dataKey="value" radius={[2, 2, 0, 0]} isAnimationActive={false}>
            {data.map((d, i) => (
              <Cell key={d.i} fill={i === data.length - 1 ? CHART.current : CHART.previous} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
