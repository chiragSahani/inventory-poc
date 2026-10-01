export type Parsed<T> =
  { kind: "blank" } | { kind: "ok"; value: T } | { kind: "bad" };

const BLANK: { kind: "blank" } = { kind: "blank" };
const BAD: { kind: "bad" } = { kind: "bad" };
const AMOUNT_RE = /^\d+(\.\d+)?$/;
const CURRENCY_RE = /^(₹|rs\.?|inr)/i;

export function cleanText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const text = (typeof v === "string" ? v : String(v))
    .replace(/\s+/g, " ")
    .trim();
  return text === "" ? null : text;
}

export function displayCell(v: unknown): string {
  return cleanText(v) ?? "";
}

export function parseAmount(v: unknown): Parsed<number> {
  if (typeof v === "number") {
    return Number.isFinite(v) && v >= 0 ? { kind: "ok", value: v } : BAD;
  }
  const text = cleanText(v);
  if (text === null) return BLANK;
  const stripped = text.replace(CURRENCY_RE, "").replace(/[,\s]/g, "");
  if (!AMOUNT_RE.test(stripped)) return BAD;
  return { kind: "ok", value: Number(stripped) };
}

export function parseWhole(v: unknown, max: number): Parsed<number> {
  const amount = parseAmount(v);
  if (amount.kind !== "ok") return amount;
  const ok = Number.isInteger(amount.value) && amount.value <= max;
  return ok ? amount : BAD;
}

export function parseCriticality(
  v: unknown,
): Parsed<"Vital" | "Essential" | "Desirable"> {
  const text = cleanText(v);
  if (text === null) return BLANK;
  const first = text[0].toUpperCase();
  if (first === "V") return { kind: "ok", value: "Vital" };
  if (first === "E") return { kind: "ok", value: "Essential" };
  if (first === "D") return { kind: "ok", value: "Desirable" };
  return BAD;
}

export function parseTracking(v: unknown): Parsed<"bulk" | "serial"> {
  const text = cleanText(v);
  if (text === null) return BLANK;
  const first = text[0].toUpperCase();
  if (first === "B") return { kind: "ok", value: "bulk" };
  if (first === "S") return { kind: "ok", value: "serial" };
  return BAD;
}

export function normKey(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function letterOf(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}
