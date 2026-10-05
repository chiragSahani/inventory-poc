import type { ReactElement } from "react";
import { variancePhrase, type CountLine } from "../../lib/stockCounts";
import { Badge } from "../ui/Badge";

interface Props {
  lines: CountLine[];
  selectedSku: string | null;
  waiting: Set<string>;
  onPick: (sku: string) => void;
}

function State({ line, waiting }: { line: CountLine; waiting: boolean }): ReactElement {
  if (waiting) return <Badge tone="warning" icon="alert">Waiting to sync</Badge>;
  if (line.counted === null) return <Badge tone="neutral">Not counted</Badge>;
  const v = line.variance ?? 0;
  return <Badge tone={v === 0 ? "success" : "warning"} icon={v === 0 ? "check" : "alert"}>{variancePhrase(v)}</Badge>;
}

// Each part is a button, so it is reachable by keyboard and a big target on a phone.
export function LineList({ lines, selectedSku, waiting, onPick }: Props): ReactElement {
  if (lines.length === 0) return <p className="m-0 p-5 t-callout text-(--text-secondary)">Nothing to show here.</p>;
  return (
    <ul aria-label="Parts in this count" className="m-0 list-none divide-y divide-(--border-subtle) p-0">
      {lines.map((l) => (
        <li key={l.sku}>
          <button
            type="button"
            onClick={() => onPick(l.sku)}
            aria-current={l.sku === selectedSku ? "true" : undefined}
            className={`flex min-h-(--row-min) w-full cursor-pointer flex-wrap items-center justify-between gap-2 border-0 px-5 py-3 text-left font-[inherit] ${l.sku === selectedSku ? "bg-(--bg-selected)" : "bg-transparent hover:bg-(--bg-hover)"}`}
          >
            <span className="min-w-0">
              <span className="block t-callout font-semibold text-(--text-primary)">{l.name}</span>
              <span className="block t-footnote text-(--text-secondary) t-mono">{[l.sku, l.rack, l.bin].filter(Boolean).join(" · ")}</span>
            </span>
            <State line={l} waiting={waiting.has(l.sku)} />
          </button>
        </li>
      ))}
    </ul>
  );
}
