import { useRef, useState, type ChangeEvent, type DragEvent, type ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useGSAP } from "@gsap/react";
import { success } from "../../lib/motion";
import type { HttpError } from "../../lib/http";
import {
  IMPORT_FIELDS,
  commitImport,
  downloadTemplate,
  previewImport,
  readHeaders,
  type Columns,
  type ImportAction,
  type ImportField,
  type ImportPreview,
  type ImportResult,
} from "../../lib/partImport";
import { Banner, PrimaryButton, SecondaryButton, Spinner } from "../Buttons";
import { Select } from "../Field";
import { Sheet } from "../Sheet";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS_SHOWN = 200;
const RESULT_LABEL: Record<ImportAction, string> = {
  add: "New",
  update: "Already in list",
  skip: "Skipped",
  error: "Fix in your file",
};

interface Props {
  onClose: () => void;
  onPrintNew: () => void;
}

function Chip({ label, value, tone }: { label: string; value: number; tone?: "danger" }): ReactElement {
  return (
    <span
      className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-well px-3 text-[13px] ${tone === "danger" && value > 0 ? "text-danger" : "text-label-2"}`}
    >
      {label} <b className="font-semibold text-inherit">{value}</b>
    </span>
  );
}

function Tick(): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const circle = useRef<HTMLDivElement>(null);
  const check = useRef<SVGPathElement>(null);
  useGSAP(
    () => {
      if (circle.current && check.current) success(circle.current, check.current);
    },
    { scope: root },
  );
  return (
    <div ref={root}>
      <div
        ref={circle}
        aria-hidden="true"
        className="grid size-16 place-items-center rounded-full bg-success text-on-primary"
      >
        <svg
          width="34"
          height="34"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path ref={check} d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </div>
    </div>
  );
}

function Rows({ preview }: { preview: ImportPreview }): ReactElement {
  const shown = preview.rows.slice(0, MAX_ROWS_SHOWN);
  return (
    <div className="grid gap-2">
      <div className="overflow-x-auto rounded-[12px] border-[0.5px] border-hair">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="bg-well text-label-2">
              <th className="px-3 py-2 font-medium">Row</th>
              <th className="px-3 py-2 font-medium">Part</th>
              <th className="px-3 py-2 font-medium">Result</th>
              <th className="px-3 py-2 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.row} className="border-t-[0.5px] border-hair align-top">
                <td className="px-3 py-2 text-label-3">{r.row}</td>
                <td className="px-3 py-2">{r.data.name ?? "—"}</td>
                <td
                  className={`whitespace-nowrap px-3 py-2 font-medium ${r.action === "error" ? "text-danger" : ""}`}
                >
                  {RESULT_LABEL[r.action]}
                </td>
                <td className="px-3 py-2">
                  {r.errors.map((m) => (
                    <p key={m} className="m-0 text-danger">
                      {m}
                    </p>
                  ))}
                  {r.warnings.map((m) => (
                    <p key={m} className="m-0 text-label-2">
                      {m}
                    </p>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {preview.rows.length > shown.length ? (
        <p className="m-0 text-[12px] text-label-3">
          Showing the first {MAX_ROWS_SHOWN} of {preview.rows.length} rows.
        </p>
      ) : null}
    </div>
  );
}

function importLabel({ add, update }: Record<ImportAction, number>): string {
  if (add === 0 && update > 0) return `Update ${update} existing ${update === 1 ? "part" : "parts"}`;
  return `Import ${add} new ${add === 1 ? "part" : "parts"}`;
}

export function ImportSheet({ onClose, onPrintNew }: Props): ReactElement {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Columns | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const check = useMutation<ImportPreview, HttpError, { file: File; mapping: Columns | null }>({
    mutationFn: (v) => previewImport(v.file, v.mapping),
    onSuccess: (data, v) => {
      setPreview(data);
      if (!v.mapping) setMapping(data.columns);
    },
    onError: (err) => setProblem(err.message),
  });
  const commit = useMutation<ImportResult, HttpError, { file: File; mapping: Columns }>({
    mutationFn: (v) => commitImport(v.file, v.mapping),
    onSuccess: (data) => {
      setResult(data);
      void client.invalidateQueries({ queryKey: ["parts"] });
    },
    onError: (err) => setProblem(err.message),
  });

  const choose = (picked: File | undefined): void => {
    if (!picked) return;
    setProblem(null);
    if (!/\.(xlsx|xls|csv)$/i.test(picked.name)) return setProblem("Use an .xlsx, .xls or .csv file.");
    if (picked.size > MAX_BYTES) return setProblem("That file is over 5 MB. Split it into smaller files.");
    setFile(picked);
    setPreview(null);
    setMapping(null);
    void readHeaders(picked).then(setHeaders);
    check.mutate({ file: picked, mapping: null });
  };

  const remap = (field: ImportField, header: string): void => {
    if (!file || !mapping) return;
    const next = { ...mapping, [field]: header === "" ? null : header };
    setMapping(next);
    check.mutate({ file, mapping: next });
  };

  const options = (field: ImportField): string[] => {
    const detected = preview?.columns[field];
    return [...new Set([...headers, ...(detected ? [detected] : [])])];
  };

  if (result) {
    return (
      <Sheet title="Upload Excel" onClose={onClose}>
        <div className="grid justify-items-start gap-4">
          <Tick />
          <h3 className="m-0 text-[20px] font-semibold tracking-[-0.02em]">Import finished</h3>
          <div className="flex flex-wrap gap-2">
            <Chip label="New" value={result.created} />
            <Chip label="Updated" value={result.updated} />
            <Chip label="Skipped" value={result.skipped} />
          </div>
          <div className="mt-2 grid w-full gap-2">
            {result.created > 0 ? (
              <PrimaryButton onClick={onPrintNew}>
                Print {result.created} new {result.created === 1 ? "label" : "labels"}
              </PrimaryButton>
            ) : null}
            <SecondaryButton onClick={onClose}>Done</SecondaryButton>
          </div>
        </div>
      </Sheet>
    );
  }

  const importable = preview ? preview.counts.add + preview.counts.update : 0;
  const drop = (e: DragEvent): void => {
    e.preventDefault();
    choose(e.dataTransfer.files[0]);
  };

  return (
    <Sheet title="Upload Excel" onClose={onClose}>
      <div className="grid gap-5">
        {problem ? <Banner text={problem} /> : null}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={drop}
          className="grid justify-items-center gap-3 rounded-[16px] border border-dashed border-field bg-well px-4 py-6 text-center"
        >
          <p className="m-0 text-[14px] text-label-2">
            {file ? file.name : "Drop an Excel or CSV file here (up to 5 MB)"}
          </p>
          <input
            id="import-file"
            type="file"
            accept=".xlsx,.xls,.csv"
            className="peer sr-only"
            onChange={(e: ChangeEvent<HTMLInputElement>) => choose(e.target.files?.[0])}
          />
          <label
            htmlFor="import-file"
            className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] bg-fill px-4 text-[15px] font-semibold shadow-thumb peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-accent/50"
          >
            {file ? "Choose another file" : "Choose a file"}
          </label>
        </div>
        <button
          type="button"
          onClick={() => void downloadTemplate()}
          className="min-h-[44px] cursor-pointer justify-self-start border-0 bg-transparent p-0 font-[inherit] text-[14px] font-medium text-accent hover:underline"
        >
          Download blank template
        </button>

        {check.isPending ? (
          <p role="status" className="m-0 flex items-center gap-2 text-[14px] text-label-2">
            <Spinner /> Checking your file…
          </p>
        ) : null}

        {preview && mapping ? (
          <>
            <section className="grid gap-3">
              <h3 className="m-0 text-[16px] font-semibold">Check the columns</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {IMPORT_FIELDS.map((f) => (
                  <Select
                    key={f.key}
                    id={`map-${f.key}`}
                    label={f.label}
                    value={mapping[f.key] ?? ""}
                    onChange={(e) => remap(f.key, e.target.value)}
                  >
                    <option value="">Not in my file</option>
                    {options(f.key).map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                ))}
              </div>
            </section>
            <section className="grid gap-3">
              <h3 className="m-0 text-[16px] font-semibold">Check the rows</h3>
              <div className="flex flex-wrap gap-2">
                <Chip label="New" value={preview.counts.add} />
                <Chip label="Already in list" value={preview.counts.update} />
                <Chip label="Skipped" value={preview.counts.skip} />
                <Chip label="Errors" value={preview.counts.error} tone="danger" />
              </div>
              {preview.counts.error > 0 ? (
                <p className="m-0 text-[13px] text-label-2">
                  Rows marked "Fix in your file" are left out. Correct them and upload the file again.
                </p>
              ) : null}
              <Rows preview={preview} />
            </section>
            <PrimaryButton
              disabled={importable === 0 || commit.isPending || check.isPending}
              aria-busy={commit.isPending}
              onClick={() => {
                setProblem(null);
                if (file) commit.mutate({ file, mapping });
              }}
              className="w-full"
            >
              {commit.isPending ? <Spinner /> : null}
              {importLabel(preview.counts)}
            </PrimaryButton>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
