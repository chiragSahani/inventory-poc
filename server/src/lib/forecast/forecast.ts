export type Pattern = "idle" | "steady" | "occasional" | "rising" | "slowing";
export type Confidence = "Low" | "Medium" | "High" | "—";

export interface StockMove {
  qty: number;
  created_at: Date | string;
}

export interface ForecastResult {
  weeks: number[];
  events: number;
  rate: number;
  pattern: Pattern;
  conf: Confidence;
}

const DAY_MS = 86_400_000;

function sum(values: number[]): number {
  return values.reduce((a, v) => a + v, 0);
}

function confidence(events: number): Confidence {
  if (events >= 6) return "High";
  if (events >= 3) return "Medium";
  return "Low";
}

function baseRate(
  weeks: number[],
  total: number,
  nonZeroWeeks: number,
): { rate: number; pattern: Pattern } {
  const nW = weeks.length;
  const avgPerDay = total / (nW * 7);
  if (nonZeroWeeks / nW >= 0.5) {
    let level = sum(weeks.slice(0, 4)) / 4;
    for (const v of weeks) level = 0.3 * v + 0.7 * level;
    return { rate: Math.max(level / 7, avgPerDay * 0.5), pattern: "steady" };
  }
  return {
    rate: total / nonZeroWeeks / ((nW / nonZeroWeeks) * 7),
    pattern: "occasional",
  };
}

export function forecast(
  moves: StockMove[],
  since: Date,
  now: Date = new Date(),
): ForecastResult {
  const nW = Math.max(
    4,
    Math.ceil((now.getTime() - since.getTime()) / DAY_MS / 7),
  );
  const weeks = new Array<number>(nW).fill(0);

  const issues = moves.filter((m) => m.qty < 0);
  for (const m of issues) {
    const w = Math.min(
      nW - 1,
      Math.max(
        0,
        Math.floor(
          (new Date(m.created_at).getTime() - since.getTime()) / DAY_MS / 7,
        ),
      ),
    );
    weeks[w] -= m.qty;
  }

  const events = issues.length;
  if (!events) return { weeks, events, rate: 0, pattern: "idle", conf: "—" };

  const total = sum(weeks);
  const base = total / (nW * 7);
  let { rate, pattern } = baseRate(
    weeks,
    total,
    weeks.filter((v) => v > 0).length,
  );

  const recent = sum(weeks.slice(-4)) / 28;
  if (events >= 3 && recent > 1.6 * base) {
    pattern = "rising";
    rate = 0.5 * recent + 0.5 * rate;
  } else if (events >= 3 && recent < 0.4 * base) {
    pattern = "slowing";
    rate = 0.7 * rate + 0.3 * recent;
  }

  return { weeks, events, rate, pattern, conf: confidence(events) };
}
