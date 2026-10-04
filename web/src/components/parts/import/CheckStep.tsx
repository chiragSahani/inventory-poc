import { useEffect, useRef, type ReactElement } from "react";
import { formatNumber } from "../../../lib/format";
import { importCount, type OnExisting, type ParsedSheet, type Problem, type Validation } from "../../../lib/partImport";
import { Alert } from "../../ui/Alert";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Select } from "../../ui/Select";
import { Skeleton } from "../../ui/Skeleton";

interface CheckStepProps {
  sheet: ParsedSheet;
  columns: number;
  validation: Validation | null;
  error: string | null;
  onExisting: OnExisting;
  printNew: boolean;
  progress: { done: number; total: number } | null;
  onChangeFile: () => void;
  onExistingChange: (value: OnExisting) => void;
  onPrintNewChange: (value: boolean) => void;
  onDownload: () => void;
  onRetry: () => void;
  onBack: () => void;
  onImport: () => void;
}

const SHOWN = 100;
const plural = (n: number, word: string): string => `${formatNumber(n)} ${word}${n === 1 ? "" : "s"}`;

function ProblemTable({ problems }: { problems: Problem[] }): ReactElement {
  const shown = problems.slice(0, SHOWN);
  return (
    <div className="mt-4 max-h-64 overflow-auto rounded-(--radius-lg) border border-(--border-subtle)">
      <table className="w-full border-collapse">
        <caption className="sr-only">Rows that need fixing</caption>
        <thead>
          <tr>
            {["Row", "Problem", "How to fix"].map((h) => (
              <th key={h} scope="col" className="sticky top-0 border-b border-(--border-subtle) bg-(--bg-canvas) px-4 py-2 text-left t-subhead font-medium text-(--text-secondary)">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((p) => (
            <tr key={`${p.row}-${p.field}`} className="border-b border-(--border-subtle) align-top last:border-b-0">
              <th scope="row" className="px-4 py-2 text-left t-callout font-semibold tabular">
                {p.row}
              </th>
              <td className="px-4 py-2 t-callout">{p.message}</td>
              <td className="px-4 py-2 t-callout text-(--text-secondary)">{p.fix}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {problems.length > SHOWN ? (
        <p className="m-0 px-4 py-2 t-subhead text-(--text-secondary)">
          And {formatNumber(problems.length - SHOWN)} more. Download the problem rows to see them all.
        </p>
      ) : null}
    </div>
  );
}

export function CheckStep(p: CheckStepProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const v = p.validation;
  const bad = new Set(v?.problems.map((x) => x.row)).size;
  const count = v ? importCount(v, p.onExisting) : 0;
  const busy = p.progress !== null;

  return (
    <div className="mt-6" aria-busy={v === null && p.error === null}>
      <h3 ref={heading} tabIndex={-1} className="sr-only">
        Check your parts
      </h3>
      <div className="flex flex-wrap items-center gap-3 rounded-(--radius-lg) bg-(--bg-canvas) px-4 py-3">
        <Icon name="file" size={24} className="text-(--text-secondary)" />
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate t-callout font-semibold">{p.sheet.fileName}</p>
          <p className="m-0 t-footnote text-(--text-secondary)">
            {p.sheet.sheetName} · {plural(p.sheet.rows.length, "row")} · {plural(p.columns, "column")} matched
          </p>
        </div>
        <Button variant="tertiary" size="sm" disabled={busy} onClick={p.onChangeFile}>
          Change file
        </Button>
      </div>

      {p.error ? <Alert bare message={p.error} onRetry={p.onRetry} /> : null}
      {v === null && p.error === null ? (
        <div className="mt-4 grid gap-2" role="status">
          <span className="sr-only">Checking your sheet…</span>
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : null}

      {v ? (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge tone="success" icon="check">{`${formatNumber(v.ready)} ready`}</Badge>
            <Badge tone="warning" icon="alert">{`${formatNumber(bad)} need fixing`}</Badge>
            <Badge tone="info">{`${formatNumber(v.existing)} already exist`}</Badge>
          </div>
          {v.problems.length > 0 ? <ProblemTable problems={v.problems} /> : null}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Select
              label="If a part already exists"
              value={p.onExisting}
              hint="We match on code, then on part number."
              disabled={busy}
              options={[
                { value: "update", label: "Update its quantity and details" },
                { value: "skip", label: "Skip it" },
              ]}
              onChange={(value) => p.onExistingChange(value === "skip" ? "skip" : "update")}
            />
            <label className="flex min-h-(--control-md) cursor-pointer items-center gap-3 self-end t-callout">
              <input type="checkbox" checked={p.printNew} disabled={busy} onChange={(e) => p.onPrintNewChange(e.target.checked)} className="size-5 cursor-pointer accent-(--action-primary)" />
              Print labels for new parts after import
            </label>
          </div>
          {bad > 0 ? (
            <p className="m-0 mt-4 t-subhead text-(--text-secondary)">
              The {plural(bad, "row")} with problems {bad === 1 ? "is" : "are"} skipped. Fix {bad === 1 ? "it" : "them"} in Excel and upload again, or add them by hand later.
            </p>
          ) : null}
          {bad > 0 ? (
            <Button variant="tertiary" size="sm" icon="download" className="mt-2" onClick={p.onDownload}>
              Download problem rows
            </Button>
          ) : null}
        </>
      ) : null}

      {p.progress ? (
        <div className="mt-4" role="status">
          <label className="block t-subhead text-(--text-secondary)">
            Importing {formatNumber(p.progress.done)} of {formatNumber(p.progress.total)} rows
            <progress value={p.progress.done} max={p.progress.total} className="mt-1 block h-2 w-full accent-(--action-primary)" />
          </label>
        </div>
      ) : null}

      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" disabled={busy} onClick={p.onBack}>
          Back
        </Button>
        <Button loading={busy} disabled={v === null || count === 0} onClick={p.onImport}>
          {`Import ${plural(count, "part")}`}
        </Button>
      </div>
    </div>
  );
}
