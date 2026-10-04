import type { ReactElement } from "react";
import { formatNumber } from "../../lib/format";
import { Button } from "../ui/Button";

interface BulkBarProps {
  count: number;
  canPrint: boolean;
  onPrint: () => void;
  onExport: () => void;
  onClear: () => void;
}

// The live region stays on the page, so a change from "2 selected" to "3 selected" is read out politely.
export function BulkBar({ count, canPrint, onPrint, onExport, onClear }: BulkBarProps): ReactElement {
  return (
    <div>
      <p role="status" aria-live="polite" className="sr-only">
        {count > 0 ? `${formatNumber(count)} selected` : ""}
      </p>
      {count > 0 ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-(--border-subtle) bg-(--bg-selected) px-4 py-2">
          <span aria-hidden="true" className="t-callout font-semibold tabular text-(--text-primary)">
            {formatNumber(count)} selected
          </span>
          {canPrint ? (
            <Button size="sm" icon="printer" onClick={onPrint}>
              {`Print ${formatNumber(count)} labels`}
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" icon="download" onClick={onExport}>
            Export
          </Button>
          <Button size="sm" variant="tertiary" onClick={onClear}>
            Clear selection
          </Button>
        </div>
      ) : null}
    </div>
  );
}
