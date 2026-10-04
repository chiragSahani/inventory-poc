import { useEffect, useRef, useState, type ReactElement } from "react";
import { Alert } from "../ui/Alert";
import { IconButton } from "../ui/IconButton";
import { Button } from "../ui/Button";

interface Detector {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (options: { formats: string[] }) => Detector;
interface TorchCapable {
  getCapabilities?: () => { torch?: boolean };
}

const FORMATS = ["code_128", "ean_13", "qr_code"];
const HELP_URL = "https://support.google.com/chrome/answer/2693767";
type Status = "asking" | "live" | "denied" | "failed";

interface CameraViewProps {
  onCode: (code: string) => void;
  /** Card view only: the phone view stays on while the page is open. */
  onStop?: () => void;
  /** "fill" is the full-bleed phone viewfinder. */
  variant?: "card" | "fill";
}

const COOLDOWN_MS = 1500;

// The camera sees the same label many times a second. A code counts once until it has been out of
// view for a moment, so pointing steadily at a label does not add to the quantity.
function once(emit: (code: string) => void): (code: string) => void {
  let last = "";
  let seen = 0;
  return (code) => {
    const now = Date.now();
    const repeat = code === last && now - seen < COOLDOWN_MS;
    last = code;
    seen = now;
    if (!repeat) emit(code);
  };
}

// Native BarcodeDetector when the browser has it, otherwise zxing. Code 128, EAN-13 and QR.
async function watch(video: HTMLVideoElement, stream: MediaStream, found: (code: string) => void): Promise<() => void> {
  const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (Native) {
    const detector = new Native({ formats: FORMATS });
    const timer = setInterval(() => {
      void detector.detect(video).then((codes) => {
        if (codes[0]) found(codes[0].rawValue);
      }).catch(() => undefined);
    }, 200);
    return () => clearInterval(timer);
  }
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import("@zxing/browser"),
    import("@zxing/library"),
  ]);
  const hints = new Map([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128, BarcodeFormat.EAN_13, BarcodeFormat.QR_CODE]],
  ]);
  const controls = await new BrowserMultiFormatReader(hints).decodeFromStream(stream, video, (result) => {
    if (result) found(result.getText());
  });
  return () => controls.stop();
}

export function CameraView({ onCode, onStop, variant = "card" }: CameraViewProps): ReactElement {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const latest = useRef(onCode);
  const [status, setStatus] = useState<Status>("asking");
  const [torch, setTorch] = useState<boolean | null>(null);

  useEffect(() => {
    latest.current = onCode;
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopWatching: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const el = video.current;
        if (cancelled || !el) return;
        el.srcObject = stream;
        await el.play();
        const [first] = stream.getVideoTracks();
        track.current = first ?? null;
        const caps = (first as unknown as TorchCapable | undefined)?.getCapabilities?.();
        setTorch(caps?.torch ? false : null);
        setStatus("live");
        stopWatching = await watch(el, stream, once((code) => latest.current(code)));
      } catch (err) {
        const blocked = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
        setStatus(blocked ? "denied" : "failed");
      }
    })();
    return () => {
      cancelled = true;
      stopWatching?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleTorch = (): void => {
    const next = !torch;
    void track.current
      ?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      .then(() => setTorch(next))
      .catch(() => setTorch(null));
  };

  const fill = variant === "fill";
  const problem = problemAlert(status, onStop);
  if (problem) {
    return fill ? <div className="grid size-full min-h-72 content-center bg-(--bg-inverse) p-4">{problem}</div> : problem;
  }

  const torchButton =
    torch !== null ? (
      <IconButton
        label="Torch"
        icon="flash"
        aria-pressed={torch}
        onClick={toggleTorch}
        className={`absolute ${fill ? "top-4 right-4" : "right-3 bottom-3"} ${torch ? "bg-(--bg-surface)" : "bg-(--bg-inverse) text-(--text-inverse)"}`}
      />
    ) : null;
  const viewfinder = (
    <>
      <video ref={video} muted playsInline className="size-full object-cover" aria-label="Camera view" />
      <Marks />
      {torchButton}
    </>
  );

  if (fill) {
    return (
      <div className="relative size-full min-h-72 overflow-hidden bg-(--bg-inverse)">
        {status === "asking" ? (
          <div className="absolute inset-x-4 top-4 z-10">
            <Alert bare tone="info" message="Allow camera access to scan." />
          </div>
        ) : null}
        {viewfinder}
        <p className="absolute inset-x-0 bottom-4 m-0 text-center t-callout font-semibold text-(--text-inverse)">
          Point at a part label
        </p>
      </div>
    );
  }
  return (
    <div>
      {status === "asking" ? <Alert bare tone="info" message="Allow camera access to scan." /> : null}
      <div className="relative mt-3 aspect-[16/10] overflow-hidden rounded-(--radius-xl) bg-(--bg-inverse)">{viewfinder}</div>
      {onStop ? (
        <div className="mt-3 flex justify-end">
          <Button variant="secondary" onClick={onStop}>
            Stop camera
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Marks(): ReactElement {
  return (
    <>
      <span aria-hidden="true" className="absolute top-4 left-4 size-8 rounded-tl-(--radius-md) border-t-4 border-l-4 border-(--text-inverse)" />
      <span aria-hidden="true" className="absolute top-4 right-4 size-8 rounded-tr-(--radius-md) border-t-4 border-r-4 border-(--text-inverse)" />
      <span aria-hidden="true" className="absolute bottom-4 left-4 size-8 rounded-bl-(--radius-md) border-b-4 border-l-4 border-(--text-inverse)" />
      <span aria-hidden="true" className="absolute right-4 bottom-4 size-8 rounded-br-(--radius-md) border-r-4 border-b-4 border-(--text-inverse)" />
      <span aria-hidden="true" className="scan-line absolute inset-x-6 h-0.5 bg-(--action-primary)" />
    </>
  );
}

function problemAlert(status: Status, onStop?: () => void): ReactElement | null {
  const close = onStop ? (
    <Button variant="secondary" size="sm" onClick={onStop}>
      Close
    </Button>
  ) : null;
  if (status === "denied") {
    return (
      <Alert
        bare
        tone="warning"
        message="Camera is blocked. Allow it in your browser settings, or use the handheld scanner."
        actions={
          <>
            <a href={HELP_URL} target="_blank" rel="noopener noreferrer" className="t-callout font-semibold text-(--warning-fg)">
              How to allow
            </a>
            {close}
          </>
        }
      />
    );
  }
  if (status === "failed") {
    return <Alert bare message="The camera couldn't start. Use the handheld scanner or type the code." actions={close} />;
  }
  return null;
}
