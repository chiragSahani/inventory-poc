import { useEffect, useRef, useState } from "react";

// What is typed shows at once; `commit` runs 300ms after the last keystroke.
export function useSearchText(initial: string, commit: (value: string) => void): [string, (value: string) => void] {
  const [text, setText] = useState(initial);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const change = (value: string): void => {
    setText(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => commit(value.trim()), 300);
  };
  return [text, change];
}
