import { useState, type FormEvent, type ReactElement, type RefObject } from "react";
import type { Mode } from "../../lib/scan";
import { useHasCamera } from "../../hooks/useHasCamera";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { TextField } from "../ui/TextField";
import { CameraView } from "./CameraView";

export const CODE_FIELD_ID = "scan-code";

interface ScannerCardProps {
  fieldRef: RefObject<HTMLInputElement | null>;
  value: string;
  onValue: (value: string) => void;
  onSubmit: (code: string) => void;
  listening: boolean;
  mode?: Mode | null;
}

export function ScannerCard({ fieldRef, value, onValue, onSubmit, listening, mode = null }: ScannerCardProps): ReactElement {
  const hasCamera = useHasCamera();
  const [cameraOn, setCameraOn] = useState(false);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (value.trim()) onSubmit(value.trim());
  };

  return (
    <Card as="section" aria-labelledby="scanner-title" className="p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="scanner-title" className="m-0 t-panel text-(--text-primary)">
          Find the part
        </h2>
        {mode ? <span className="t-footnote font-semibold tracking-wide text-(--text-secondary) uppercase">{mode === "issue" ? "Stock out" : "Stock in"}</span> : null}
      </div>
      <button
        type="button"
        onClick={() => fieldRef.current?.focus()}
        className="mt-2 flex min-h-(--control-md) w-full cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-[inherit] t-body"
      >
        <span aria-hidden="true" className={`size-2.5 rounded-full ${listening ? "pulse-dot bg-(--success-fg)" : "bg-(--text-secondary)"}`} />
        <span className={listening ? "font-semibold text-(--success-fg)" : "text-(--text-secondary)"}>
          {listening ? "Ready to scan" : "Paused. Click here or press / to resume"}
        </span>
      </button>

      <form onSubmit={submit} className="mt-2">
        <TextField
          ref={fieldRef}
          id={CODE_FIELD_ID}
          label="Part code"
          size="lg"
          mono
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="Scan or type, e.g. ACC-BP-1042"
          value={value}
          onChange={(e) => onValue(e.target.value)}
        />
      </form>

      {hasCamera === true && !cameraOn ? (
        <Button variant="secondary" icon="camera" className="mt-4" onClick={() => setCameraOn(true)}>
          Use camera
        </Button>
      ) : null}
      {cameraOn ? (
        <CameraView
          onCode={(code) => {
            setCameraOn(false);
            onSubmit(code);
          }}
          onStop={() => setCameraOn(false)}
        />
      ) : null}

      <p className="m-0 mt-4 t-caption text-(--text-secondary)">Scan the same part again to add 1 more. Press / to jump to the code field.</p>
    </Card>
  );
}
