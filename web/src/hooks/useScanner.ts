import { useEffect, useRef, useState } from "react";
import { createBurstDetector, isTypingTarget } from "../lib/scanner";

// Page-wide scanner input: a fast burst of characters ending in Enter becomes a code, wherever focus
// is, unless a dialog, select or text field has it. "/" brings focus back to the code field.
export function useScannerBurst(onCode: (code: string) => void, focusField: () => void): void {
  const detector = useRef(createBurstDetector());
  const latest = useRef({ onCode, focusField });
  useEffect(() => {
    latest.current = { onCode, focusField };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) {
        detector.current.reset();
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        latest.current.focusField();
        return;
      }
      const code = detector.current.push(e.key, e.timeStamp);
      if (code) {
        e.preventDefault();
        latest.current.onCode(code);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

// "Ready" while nothing that types has focus (or the code field has it); "Paused" otherwise.
export function useListening(fieldId: string): boolean {
  const [ready, setReady] = useState(true);
  useEffect(() => {
    const update = (): void => {
      const active = document.activeElement;
      setReady(!active || active.id === fieldId || !isTypingTarget(active));
    };
    const afterBlur = (): void => void setTimeout(update, 0);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", afterBlur);
    update();
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", afterBlur);
    };
  }, [fieldId]);
  return ready;
}
