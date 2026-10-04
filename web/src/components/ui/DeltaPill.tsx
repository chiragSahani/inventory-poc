import type { ReactElement } from "react";

interface DeltaPillProps {
  /** Percent change, or null when there is nothing earlier to compare with. */
  pct: number | null;
  /** What it is compared with: "last month". */
  against: string;
}

// A soft pill: an arrow, the change and what it is against. It says up or down in words as well, never only in colour.
export function DeltaPill({ pct, against }: DeltaPillProps): ReactElement {
  if (pct === null) {
    return <span className="inline-flex h-6 items-center rounded-full bg-(--bg-muted) px-2 t-footnote text-(--text-secondary)">New this period</span>;
  }
  const flat = pct === 0;
  const direction = pct > 0 ? { arrow: "↑", word: "up" } : { arrow: "↓", word: "down" };
  const arrow = flat ? "→" : direction.arrow;
  const word = flat ? "no change" : `${direction.word} ${Math.abs(pct)}%`;
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-(--bg-muted) px-2 t-footnote text-(--text-primary)">
      <span aria-hidden="true">
        {arrow} {flat ? "0%" : `${Math.abs(pct)}%`} vs {against}
      </span>
      <span className="sr-only">
        {word} on {against}
      </span>
    </span>
  );
}
