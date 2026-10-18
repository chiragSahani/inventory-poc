import { useEffect, useRef, useState, type ReactElement } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { formatNumber } from "../../lib/format";
import { HttpError } from "../../lib/http";
import { autoMatch, importFields, type Mapping } from "../../lib/partColumns";
import {
  ImportStopped,
  downloadProblemRows,
  runImport,
  validateRows,
  withoutProblems,
  type ImportTotals,
  type OnExisting,
  type ParsedSheet,
  type Validation,
} from "../../lib/partImport";
import { useToast } from "../Toast";
import { Dialog } from "../ui/Dialog";
import { CheckStep } from "./import/CheckStep";
import { DoneStep } from "./import/DoneStep";
import { MatchStep } from "./import/MatchStep";
import { StepIndicator, type Step } from "./import/StepIndicator";
import { UploadStep } from "./import/UploadStep";

interface ImportSheetProps {
  open: boolean;
  onClose: () => void;
  /** Called with the codes of the new parts when the person asks to print their labels. */
  onPrint: (codes: string[]) => void;
}

export function ImportSheet({ open, onClose, onPrint }: ImportSheetProps): ReactElement {
  return (
    <Dialog open={open} onClose={onClose} title="Upload Excel" wide>
      {open ? <ImportFlow onClose={onClose} onPrint={onPrint} /> : null}
    </Dialog>
  );
}

const NONE: Mapping = autoMatch([]);

function ImportFlow({ onClose, onPrint }: Pick<ImportSheetProps, "onClose" | "onPrint">): ReactElement {
  const [step, setStep] = useState<Step>("Upload");
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [mapping, setMapping] = useState<Mapping>(NONE);
  const [onExisting, setOnExisting] = useState<OnExisting>("update");
  const [printNew, setPrintNew] = useState(true);
  const [totals, setTotals] = useState<ImportTotals | null>(null);

  const parsed = (s: ParsedSheet): void => {
    setSheet(s);
    setMapping(autoMatch(s.headers));
    setStep("Match columns");
  };

  return (
    <>
      <StepIndicator current={step} />
      {step === "Upload" ? <UploadStep onParsed={parsed} /> : null}
      {step === "Match columns" && sheet ? (
        <MatchStep sheet={sheet} mapping={mapping} onChange={setMapping} onBack={() => setStep("Upload")} onNext={() => setStep("Check")} />
      ) : null}
      {step === "Check" && sheet ? (
        <CheckContainer
          sheet={sheet}
          mapping={mapping}
          onExisting={onExisting}
          printNew={printNew}
          onExistingChange={setOnExisting}
          onPrintNewChange={setPrintNew}
          onChangeFile={() => setStep("Upload")}
          onBack={() => setStep("Match columns")}
          onDone={(result) => {
            setTotals(result);
            setStep("Done");
          }}
        />
      ) : null}
      {step === "Done" && totals ? (
        <DoneStep
          totals={totals}
          printNew={printNew}
          onPrint={() => {
            onClose();
            onPrint(totals.newPartIds);
          }}
          onClose={onClose}
        />
      ) : null}
    </>
  );
}

interface CheckContainerProps {
  sheet: ParsedSheet;
  mapping: Mapping;
  onExisting: OnExisting;
  printNew: boolean;
  onExistingChange: (v: OnExisting) => void;
  onPrintNewChange: (v: boolean) => void;
  onChangeFile: () => void;
  onBack: () => void;
  onDone: (totals: ImportTotals) => void;
}

// Mounted fresh each time the person reaches the Check step, so it always starts by checking the sheet.
function CheckContainer({ sheet, mapping, onExisting, onDone, ...rest }: CheckContainerProps): ReactElement {
  const client = useQueryClient();
  const toast = useToast();
  const [validation, setValidation] = useState<Validation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const importing = useRef(false);

  useEffect(() => {
    let stale = false;
    validateRows(sheet.rows, mapping).then(
      (v) => !stale && setValidation(v),
      (err: unknown) => !stale && setError(err instanceof HttpError ? err.message : "Couldn't check your sheet. Please try again."),
    );
    return () => {
      stale = true;
    };
  }, [sheet, mapping, attempt]);

  const start = async (): Promise<void> => {
    if (!validation || importing.current) return;
    importing.current = true;
    setError(null);
    try {
      const result = await runImport(withoutProblems(sheet.rows, validation.problems), mapping, onExisting, (done, total) => setProgress({ done, total }));
      toast(`Imported ${formatNumber(result.added + result.updated)} parts`);
      onDone(result);
    } catch (err) {
      setError(stoppedMessage(err, onExisting));
    } finally {
      importing.current = false;
      setProgress(null);
      await client.invalidateQueries({ queryKey: ["parts"] });
    }
  };
  const retry = (): void => {
    if (validation) return void start();
    setError(null);
    setAttempt((n) => n + 1);
  };

  return (
    <CheckStep
      {...rest}
      sheet={sheet}
      columns={importFields().filter((f) => mapping[f.key] !== null).length}
      validation={validation}
      error={error}
      onExisting={onExisting}
      progress={progress}
      onDownload={() => void downloadProblemRows(sheet, validation?.problems ?? [])}
      onRetry={retry}
      onImport={() => void start()}
    />
  );
}

function stoppedMessage(err: unknown, onExisting: OnExisting): string {
  if (!(err instanceof ImportStopped)) return "Couldn't import. Please try again.";
  if (err.saved === 0) return `${err.message} Nothing was saved. Please try again.`;
  const again = onExisting === "update" ? "updated" : "skipped";
  return `${err.message} The first ${formatNumber(err.saved)} rows were saved. Import again to finish: rows already saved are ${again}.`;
}
