import type { Metric, MetricValue } from "prom-client";

import { registry } from "../lib/metrics.js";

type Labels = Record<string, string | number>;
type Sample = MetricValue<string> & { metricName?: string };

async function samples(name: string): Promise<Sample[]> {
  const metric = registry.getSingleMetric(name) as Metric | undefined;
  if (!metric) return [];
  return (await metric.get()).values as Sample[];
}

function matches(value: Sample, labels: Labels): boolean {
  return Object.entries(labels).every(
    ([key, expected]) => String(value.labels[key]) === String(expected),
  );
}

export async function metricValue(
  name: string,
  labels: Labels = {},
): Promise<number> {
  const all = await samples(name);
  return all
    .filter((v) => !v.metricName || v.metricName === name)
    .filter((v) => matches(v, labels))
    .reduce((sum, v) => sum + v.value, 0);
}

export async function histogramCount(
  name: string,
  labels: Labels = {},
): Promise<number> {
  const all = await samples(name);
  return all
    .filter((v) => v.metricName === `${name}_count`)
    .filter((v) => matches(v, labels))
    .reduce((sum, v) => sum + v.value, 0);
}

export async function seriesLabelValues(
  name: string,
  label: string,
): Promise<Set<string>> {
  const all = await samples(name);
  return new Set(all.map((v) => String(v.labels[label])));
}
