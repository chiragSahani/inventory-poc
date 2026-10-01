const WIN_ANSI_EXTRAS = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const ELLIPSIS = "…";

function allowed(s: string): boolean {
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    const ok =
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTRAS.includes(ch);
    if (!ok) return false;
  }
  return true;
}

export function toWinAnsi(s: string): string {
  let out = "";
  for (const ch of s) {
    const folded = ch.normalize("NFKC");
    if (allowed(ch)) out += ch;
    else out += allowed(folded) ? folded : "?";
  }
  return out;
}

export type Measure = (s: string) => number;

function breakWord(word: string, width: number, measure: Measure): string[] {
  const parts: string[] = [];
  let cur = "";
  for (const ch of word) {
    if (cur !== "" && measure(cur + ch) > width) {
      parts.push(cur);
      cur = "";
    }
    cur += ch;
  }
  if (cur !== "") parts.push(cur);
  return parts;
}

function wrap(text: string, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/).filter((w) => w !== "")) {
    const joined = cur === "" ? word : `${cur} ${word}`;
    if (measure(joined) <= width) {
      cur = joined;
      continue;
    }
    if (cur !== "") lines.push(cur);
    const parts = breakWord(word, width, measure);
    cur = parts.pop() ?? "";
    lines.push(...parts);
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

function ellipsize(text: string, width: number, measure: Measure): string {
  let cur = text;
  while (cur !== "" && measure(cur + ELLIPSIS) > width) cur = cur.slice(0, -1);
  return `${cur.trimEnd()}${ELLIPSIS}`;
}

export function fitLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: Measure,
): string[] {
  const lines = wrap(text, maxWidth, measure);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines - 1);
  const rest = lines.slice(maxLines - 1).join(" ");
  return [...kept, ellipsize(rest, maxWidth, measure)];
}
