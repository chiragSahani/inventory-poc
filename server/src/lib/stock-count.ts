export type AbcClass = "A" | "B" | "C";

/** How often each class is counted: A monthly, B quarterly, C twice a year. */
export const CADENCE_DAYS: Record<AbcClass, number> = { A: 30, B: 90, C: 182 };

export interface DueClass {
  abc: AbcClass;
  cadenceDays: number;
  lastCountAt: string | null;
  due: boolean;
}

export function dueClasses(lastByClass: Partial<Record<AbcClass, Date>>, now: Date): DueClass[] {
  return (["A", "B", "C"] as const).map((abc) => {
    const last = lastByClass[abc];
    const days = last ? (now.getTime() - last.getTime()) / 86_400_000 : Infinity;
    return { abc, cadenceDays: CADENCE_DAYS[abc], lastCountAt: last ? last.toISOString() : null, due: days >= CADENCE_DAYS[abc] };
  });
}

interface Counted {
  counted: number;
  expected: number;
}

/** The share of counted lines that came out exactly right; null before anything is counted. */
export function accuracyPct(lines: Counted[]): number | null {
  if (lines.length === 0) return null;
  return Math.round((lines.filter((l) => l.counted === l.expected).length / lines.length) * 100);
}

const paise = (n: number): number => Math.round(n * 100) / 100;

export function varianceValue(lines: (Counted & { cost: number })[]): { net: number; gross: number } {
  const deltas = lines.map((l) => (l.counted - l.expected) * l.cost);
  return { net: paise(deltas.reduce((a, d) => a + d, 0)), gross: paise(deltas.reduce((a, d) => a + Math.abs(d), 0)) };
}
