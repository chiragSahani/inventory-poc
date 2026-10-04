import { lazy } from "react";

// Recharts is large, so no page loads it until a chart is on screen. Wrap the use in <Suspense fallback={<ChartSkeleton />}>.
export const BarSeriesChart = lazy(() => import("./BarSeriesChart").then((m) => ({ default: m.BarSeriesChart })));
export const LineSeriesChart = lazy(() => import("./LineSeriesChart").then((m) => ({ default: m.LineSeriesChart })));
export const DonutChart = lazy(() => import("./DonutChart").then((m) => ({ default: m.DonutChart })));
export const Sparkline = lazy(() => import("./Sparkline").then((m) => ({ default: m.Sparkline })));
export const MiniBars = lazy(() => import("./MiniBars").then((m) => ({ default: m.MiniBars })));
