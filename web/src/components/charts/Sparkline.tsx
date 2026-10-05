import type { ReactElement } from "react";

interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
}

const PAD = 3;

// A hairline trend with a faint fill and a dot on the latest point. Decorative: the number beside it carries the meaning.
export function Sparkline({ values, width = 80, height = 28 }: SparklineProps): ReactElement | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((v, i): [number, number] => [
    PAD + (i / (values.length - 1)) * (width - PAD * 2),
    PAD + (1 - (v - min) / span) * (height - PAD * 2),
  ]);
  const line = points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = points[points.length - 1] as [number, number];
  return (
    <svg aria-hidden="true" width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0">
      <path d={`${line} L${last[0].toFixed(1)} ${height} L${PAD} ${height} Z`} className="fill-(--text-tertiary) opacity-[0.06]" />
      <path d={line} fill="none" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-(--text-tertiary)" />
      <circle cx={last[0]} cy={last[1]} r="2" className="fill-(--action-primary)" />
    </svg>
  );
}
