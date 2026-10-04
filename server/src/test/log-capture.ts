import type { DestinationStream } from "pino";

export interface LogCapture {
  destination: DestinationStream;
  lines: () => Record<string, unknown>[];
  text: () => string;
  clear: () => void;
}

export function createLogCapture(): LogCapture {
  let raw: string[] = [];
  return {
    destination: {
      write(chunk: string): void {
        raw.push(chunk);
      },
    },
    lines: () =>
      raw
        .join("")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
    text: () => raw.join(""),
    clear: () => {
      raw = [];
    },
  };
}
