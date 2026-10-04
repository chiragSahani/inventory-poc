// One neutral series, the current one in the brand red. Status colours only mean status.
// Values are CSS variables from tokens.css, so a colour is changed in one place.
export const CHART = {
  current: "var(--action-primary)",
  previous: "var(--chart-previous)",
  grid: "var(--chart-grid)",
  axis: "var(--text-secondary)",
  success: "var(--success-fg)",
  warning: "var(--warning-fg)",
  danger: "var(--danger-fg)",
  neutral: "var(--chart-previous)",
} as const;

export type SliceTone = "success" | "warning" | "danger" | "neutral";

export const AXIS_PROPS = {
  tickLine: false,
  axisLine: false,
  tick: { fontSize: 12, fill: CHART.axis },
} as const;
