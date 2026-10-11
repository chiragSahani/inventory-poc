import { useEffect, useRef, type ReactElement } from "react";
import { importFields, columnLetter, missingRequired, type Field, type Mapping } from "../../../lib/partColumns";
import type { ParsedSheet } from "../../../lib/partImport";
import { Button } from "../../ui/Button";
import { Select } from "../../ui/Select";

interface MatchStepProps {
  sheet: ParsedSheet;
  mapping: Mapping;
  onChange: (mapping: Mapping) => void;
  onBack: () => void;
  onNext: () => void;
}

const PREVIEW_ROWS = 3;

function errorFor(field: Field, mapping: Mapping): string | undefined {
  const index = mapping[field.key];
  if (index === null) return field.required ? `Choose the column with the ${field.label.toLowerCase()}.` : undefined;
  const other = importFields().find((f) => f.key !== field.key && mapping[f.key] === index);
  return other ? `This column is already used for ${other.label.toLowerCase()}.` : undefined;
}

export function MatchStep({ sheet, mapping, onChange, onBack, onNext }: MatchStepProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const errors = importFields().map((f) => errorFor(f, mapping));
  const blocked = errors.some(Boolean) || missingRequired(mapping).length > 0;
  const options = sheet.headers.map((h, i) => ({ value: String(i), label: h || `Column ${columnLetter(i)}` }));
  const shown = importFields().filter((f) => mapping[f.key] !== null);

  return (
    <div className="mt-6">
      <h3 ref={heading} tabIndex={-1} className="m-0 t-body-medium">
        Match your columns to the fields
      </h3>
      <p className="m-0 mt-1 t-small-medium text-(--text-secondary)">We matched what we could from the column names. Check each one.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {importFields().map((f, i) => (
          <Select
            key={f.key}
            label={f.required ? `${f.label} (required)` : f.label}
            value={mapping[f.key] === null ? "" : String(mapping[f.key])}
            placeholder={f.required ? "Choose a column" : "Don't import"}
            options={options}
            error={errors[i]}
            onChange={(v) => onChange({ ...mapping, [f.key]: v === "" ? null : Number(v) })}
          />
        ))}
      </div>
      {shown.length > 0 ? (
        <div className="mt-6 overflow-x-auto rounded-(--radius-lg) border border-(--border-subtle)">
          <table className="w-full border-collapse">
            <caption className="px-4 py-2 text-left t-small-medium font-medium text-(--text-secondary)">First {PREVIEW_ROWS} rows of your sheet</caption>
            <thead>
              <tr>
                {shown.map((f) => (
                  <th key={f.key} scope="col" className="border-y border-(--border-subtle) bg-(--bg-canvas) px-4 py-2 text-left t-small-medium font-medium text-(--text-secondary)">
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.slice(0, PREVIEW_ROWS).map((r) => (
                <tr key={r.row} className="border-b border-(--border-subtle) last:border-b-0">
                  {shown.map((f) => (
                    <td key={f.key} className="px-4 py-2 t-body">
                      {String(r.cells[mapping[f.key] ?? 0] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
        <Button disabled={blocked} onClick={onNext}>
          Next
        </Button>
      </div>
    </div>
  );
}
