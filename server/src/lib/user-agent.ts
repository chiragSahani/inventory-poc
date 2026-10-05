export interface Device {
  /** "Chrome on Windows" */
  label: string;
  kind: "desktop" | "mobile";
}

const BROWSERS: [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/Firefox\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/Windows/, "Windows"],
  [/Android/, "Android"],
  [/iPhone|iPad|iOS/, "iOS"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

const firstMatch = (rules: [RegExp, string][], text: string): string | null => rules.find(([re]) => re.test(text))?.[1] ?? null;

/** A short, plain description of a browser from its user-agent text. Never throws on odd input. */
export function describeDevice(userAgent: string | null | undefined): Device {
  const ua = userAgent ?? "";
  const browser = firstMatch(BROWSERS, ua);
  const system = firstMatch(SYSTEMS, ua);
  const label = browser && system ? `${browser} on ${system}` : (browser ?? system ?? "Unknown device");
  return { label, kind: /Android|iPhone|iPad|Mobile/.test(ua) ? "mobile" : "desktop" };
}
