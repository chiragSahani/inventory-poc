import { useEffect, useRef, type ReactElement } from "react";
import { formatNumber } from "../../../lib/format";
import type { ImportTotals } from "../../../lib/partImport";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";

interface DoneStepProps {
  totals: ImportTotals;
  printNew: boolean;
  onPrint: () => void;
  onClose: () => void;
}

export function DoneStep({ totals, printNew, onPrint, onClose }: DoneStepProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const labels = totals.newPartIds.length;
  return (
    <div role="status" className="mt-6 flex flex-col items-center py-6 text-center">
      <span className="grid size-(--well-lg) place-items-center rounded-(--radius-xl) bg-(--success-bg) text-(--success-fg)">
        <Icon name="check" />
      </span>
      <h3 ref={heading} tabIndex={-1} className="m-0 mt-4 t-empty">
        {`${formatNumber(totals.added)} parts added, ${formatNumber(totals.updated)} updated, ${formatNumber(totals.skipped)} skipped`}
      </h3>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {printNew && labels > 0 ? (
          <Button icon="printer" onClick={onPrint}>
            {`Print ${formatNumber(labels)} ${labels === 1 ? "label" : "labels"}`}
          </Button>
        ) : null}
        <Button variant={printNew && labels > 0 ? "secondary" : "primary"} onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
