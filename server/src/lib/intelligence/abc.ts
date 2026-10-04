import type { Abc } from "./types.js";

// A is the top 80% of a year's consumption value, B the next 15%, C the last 5%. The part that carries the
// running total across a line goes in the higher class. Parts with no consumption value are C.
export function classifyAbc(items: { id: string; value: number }[]): Map<string, Abc> {
  const sorted = [...items].sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  const total = sorted.reduce((s, i) => s + i.value, 0);
  const out = new Map<string, Abc>();
  let before = 0;
  for (const item of sorted) {
    let cls: Abc = "C";
    if (item.value > 0 && total > 0) {
      if (before < total * 0.8) cls = "A";
      else if (before < total * 0.95) cls = "B";
    }
    out.set(item.id, cls);
    before += item.value;
  }
  return out;
}
