import { useRef, useState, type DragEvent, type ReactElement } from "react";
import { UNREADABLE, downloadTemplate, parseSheet, SheetError, type ParsedSheet } from "../../../lib/partImport";
import { Alert } from "../../ui/Alert";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";

interface UploadStepProps {
  onParsed: (sheet: ParsedSheet) => void;
}

// A real file input behind a label, so it works by keyboard and with a screen reader. Dropping a file works too.
export function UploadStep({ onParsed }: UploadStepProps): ReactElement {
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const read = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      onParsed(await parseSheet(file));
    } catch (err) {
      setProblem(err instanceof SheetError ? err.message : UNREADABLE);
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  const drop = (e: DragEvent): void => {
    e.preventDefault();
    setOver(false);
    void read(e.dataTransfer.files[0]);
  };

  return (
    <div className="mt-6" aria-busy={busy}>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`relative flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-(--radius-xl) border-2 border-dashed border-(--border-strong) px-6 py-10 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-(--focus-ring) ${over ? "bg-(--bg-selected)" : "bg-(--bg-canvas)"}`}
      >
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="sr-only"
          onChange={(e) => void read(e.target.files?.[0])}
        />
        <Icon name="upload" size={32} className="text-(--text-brand)" />
        <span className="t-h3">
          {busy ? "Reading your sheet…" : "Drop your Excel sheet here or "}
          {busy ? null : <span className="font-semibold text-(--text-brand) underline">Choose file</span>}
        </span>
        <span className="t-small text-(--text-secondary)">.xlsx, .xls or .csv, up to 10 MB. Nothing is uploaded until you confirm.</span>
      </label>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 t-small text-(--text-secondary)">Not sure of the columns? Start from our sheet.</p>
        <Button variant="tertiary" size="sm" icon="download" onClick={() => void downloadTemplate()}>
          Download template
        </Button>
      </div>
      {problem ? (
        <div className="mt-4">
          <Alert bare message={problem} />
        </div>
      ) : null}
    </div>
  );
}
