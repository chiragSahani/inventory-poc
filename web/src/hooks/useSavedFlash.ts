import { useCallback, useEffect, useRef, useState } from "react";

const SHOW_MS = 2000;

/** Which setting just saved. It clears itself after two seconds, so the "Saved" mark can fade away. */
export function useSavedFlash(): [string | null, (key: string) => void] {
  const [saved, setSaved] = useState<string | null>(null);
  const timer = useRef(0);
  const flash = useCallback((key: string): void => {
    window.clearTimeout(timer.current);
    setSaved(key);
    timer.current = window.setTimeout(() => setSaved(null), SHOW_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [saved, flash];
}
