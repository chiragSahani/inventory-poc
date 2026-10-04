import { useEffect, useState, type FormEvent, type ReactElement, type RefObject } from "react";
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
}

function useHasCamera(): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia || !navigator.mediaDevices.enumerateDevices) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => setHas(devices.some((d) => d.kind === "videoinput")))
      .catch(() => setHas(false));
  }, []);
  return has;
}

export function ScannerCard({ fieldRef, value, onValue, onSubmit, listening }: ScannerCardProps): ReactElement {
  const hasCamera = useHasCamera();
  const [cameraOn, setCameraOn] = useState(false);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (value.trim()) onSubmit(value.trim());
  };

  return (
    <Card as="section" aria-labelledby="scanner-title" className="p-6">
      <h2 id="scanner-title" className="sr-only">
        Scanner
      </h2>
      <button
        type="button"
        onClick={() => fieldRef.current?.focus()}
        className="flex min-h-(--control-md) w-full cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left font-[inherit] t-callout"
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

      {hasCamera && !cameraOn ? (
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

      <p className="m-0 mt-4 t-footnote text-(--text-secondary)">Tip: scan the same part again to add 1 more.</p>
    </Card>
  );
}
