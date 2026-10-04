// A hand scanner types a code very fast and finishes with Enter. A person types slower.
export const BURST_MIN_CHARS = 4;
export const BURST_MAX_GAP_MS = 40;

export interface BurstDetector {
  /** Feed each key press; returns the scanned code when Enter ends a burst, otherwise null. */
  push: (key: string, at: number) => string | null;
  reset: () => void;
}

export function createBurstDetector(minChars = BURST_MIN_CHARS, maxGapMs = BURST_MAX_GAP_MS): BurstDetector {
  let buffer = "";
  let last = 0;
  const reset = (): void => {
    buffer = "";
    last = 0;
  };
  const push = (key: string, at: number): string | null => {
    if (key === "Enter") {
      const code = buffer.length >= minChars ? buffer : null;
      reset();
      return code;
    }
    if (key.length !== 1) return null;
    buffer = last !== 0 && at - last >= maxGapMs ? key : buffer + key;
    last = at;
    return null;
  };
  return { push, reset };
}

const TYPING = "input, textarea, select, [contenteditable='true']";

// True when a key should go to whatever has focus rather than to the page-wide scanner listener.
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest(TYPING) !== null || document.querySelector("dialog[open]") !== null;
}
