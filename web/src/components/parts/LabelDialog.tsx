import { useEffect, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { formatNumber } from "../../lib/format";
import { HttpError } from "../../lib/http";
import { fetchUnprinted, markPrinted } from "../../lib/labels";
import { fetchPartsByCodes, type Part } from "../../lib/parts";
import { useToast } from "../Toast";
import { Alert } from "../ui/Alert";
import { loadBwip } from "../../lib/bwip";
import { BarcodeLabel } from "../ui/BarcodeLabel";
import { Button } from "../ui/Button";
import { getLabelSize } from "../../lib/labelSize";
import { Dialog } from "../ui/Dialog";

export type LabelSource =
  | { kind: "parts"; parts: Part[] }
  | { kind: "unprinted" }
  | { kind: "codes"; codes: string[] }
  /** One sample label, to check the printer and the paper. Nothing is marked as printed. */
  | { kind: "test" };

const TEST_PART: Part = { sku: "TEST-0001", name: "Test label", onHand: 0 };

interface LabelDialogProps {
  source: LabelSource | null;
  onClose: () => void;
}

type Phase = "loading" | "printing" | "confirm";

async function load(source: LabelSource): Promise<Part[]> {
  if (source.kind === "test") return [TEST_PART];
  if (source.kind === "parts") return source.parts;
  if (source.kind === "codes") return fetchPartsByCodes(source.codes);
  return fetchUnprinted();
}

const TITLES: Record<Phase, string> = {
  loading: "Getting labels ready",
  printing: "Printing labels",
  confirm: "Did the labels print correctly?",
};

const MAX_PER_PART = 100;

// A small part gets one label for its box. A big part gets one for each piece on hand, so each piece can carry its own.
export function labelsFor(parts: Part[]): Part[] {
  return parts.flatMap((p) => (p.tracking === "serial" ? Array.from({ length: Math.min(MAX_PER_PART, Math.max(1, p.onHand)) }, () => p) : [p]));
}

const plural = (n: number): string => `${formatNumber(n)} ${n === 1 ? "label" : "labels"}`;

// Opens the browser's print dialog with one 50 x 25 mm label per page. The labels are only marked as printed
// after the person says they came out right, so a jam or a cancelled print leaves them on the "not printed" list.
export function LabelDialog({ source, onClose }: LabelDialogProps): ReactElement | null {
  return source ? <PrintJob source={source} onClose={onClose} /> : null;
}

function PrintJob({ source, onClose }: { source: LabelSource; onClose: () => void }): ReactElement {
  const [parts, setParts] = useState<Part[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const client = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    let stale = false;
    // The barcode library is loaded before the labels render, so they are drawn by the time the print dialog opens.
    Promise.all([load(source), loadBwip()]).then(
      ([found]) => {
        if (stale) return;
        setParts(found);
        setPhase(found.length === 0 ? "confirm" : "printing");
      },
      (err: unknown) => {
        if (stale) return;
        setProblem(
          err instanceof HttpError ? err.message : "Couldn't get the labels ready. Please try again.",
        );
        setPhase("confirm");
      },
    );
    return () => {
      stale = true;
    };
  }, [source]);

  useEffect(() => {
    if (phase !== "printing") return;
    const done = (): void => setPhase("confirm");
    window.addEventListener("afterprint", done, { once: true });
    // One frame, so the labels are on the page before the print dialog reads it.
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", done);
    };
  }, [phase, attempt]);

  const confirmPrinted = async (): Promise<void> => {
    if (source.kind === "test") {
      toast("Test label looks right");
      onClose();
      return;
    }
    setMarking(true);
    setProblem(null);
    try {
      await markPrinted(parts.map((p) => p.sku));
      await client.invalidateQueries({ queryKey: ["parts"] });
      toast(`Marked ${plural(parts.length)} as printed`);
      onClose();
    } catch (err) {
      setProblem(
        err instanceof HttpError ? err.message : "Couldn't mark the labels as printed. Please try again.",
      );
    } finally {
      setMarking(false);
    }
  };
  const retry = (): void => {
    setProblem(null);
    setAttempt((n) => n + 1);
    setPhase("printing");
  };

  const sheet = labelsFor(parts);
  const size = getLabelSize();
  const nothing = phase === "confirm" && parts.length === 0;
  const failed = nothing && problem !== null;
  const title = failed ? "Couldn't get the labels" : TITLES[phase];

  return (
    <>
      <Dialog open onClose={onClose} title={nothing && !failed ? "No labels to print" : title}>
        {phase === "loading" ? (
          <p role="status" className="m-0 mt-3 t-body text-(--text-secondary)">
            One moment…
          </p>
        ) : null}
        {phase === "printing" ? (
          <p role="status" className="m-0 mt-3 t-body text-(--text-secondary)">
            In the print window, choose your label printer, paper size 50 × 25 mm, scale 100%.
            {sheet.length > parts.length ? " Big parts get one label for each piece on hand." : ""}
          </p>
        ) : null}
        {problem ? <Alert bare message={problem} /> : null}
        {nothing && !problem ? (
          <p className="m-0 mt-3 t-body text-(--text-secondary)">Every label has been printed already.</p>
        ) : null}
        {phase === "confirm" && parts.length > 0 ? (
          <p className="m-0 mt-3 t-body text-(--text-secondary)">
            {source.kind === "test" ? "A test label was sent to the printer. Check that it is sharp and sits on the label." : `${plural(sheet.length)} sent to the printer. Mark them as printed only if they came out right.`}
          </p>
        ) : null}
        {phase === "confirm" ? (
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            {nothing ? (
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
            ) : (
              <>
                <Button variant="secondary" onClick={retry}>
                  No, try again
                </Button>
                <Button loading={marking} onClick={() => void confirmPrinted()}>
                  {source.kind === "test" ? "Yes, it looks right" : "Yes, mark as printed"}
                </Button>
              </>
            )}
          </div>
        ) : null}
      </Dialog>
      {parts.length > 0
        ? createPortal(
            <div className="label-sheet" aria-hidden="true">
              {/* The paper is as big as the label, so the printer feeds one label at a time. */}
              <style>{`@page { size: ${size.width}mm ${size.height}mm; margin: 0 }`}</style>
              {sheet.map((p, i) => (
                <BarcodeLabel key={`${p.sku}-${i}`} code={p.sku} name={p.name} size={size.key} />
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
