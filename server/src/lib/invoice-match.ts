export interface MatchPart {
  id: string;
  name: string;
  partNo: string | null;
}

export interface Suggestion {
  partId: string;
  name: string;
  /** 0 to 100: how sure the guess is. */
  confidence: number;
}

const STOP = new Set(["the", "and", "for", "with", "of", "set", "pcs", "nos", "no"]);

// Words suppliers use for the same thing. Each group maps to its first word, so "brg" and "bearing" match.
const SYNONYMS: string[][] = [
  ["bearing", "brg"],
  ["filter", "element", "cartridge"],
  ["pad", "lining"],
  ["disc", "rotor"],
  ["bulb", "lamp"],
  ["hose", "pipe", "tube"],
  ["plug", "sparkplug"],
  ["belt", "vbelt"],
  ["battery", "batt"],
  ["clutch", "clutchplate"],
];
const CANON = new Map(SYNONYMS.flatMap((g) => g.map((w) => [w, g[0]] as const)));

const tokens = (s: string): string[] =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => CANON.get(t) ?? t);

/** The key a description is remembered by: lower case, letters and numbers only. */
export const aliasKey = (description: string): string => description.toLowerCase().replace(/[^a-z0-9]/g, "");

const compact = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Guesses which part an invoice line is. A part number found in the text is a near-certain match;
 * otherwise the share of shared words decides. Anything under 50 is not offered.
 */
export function suggestPart(description: string, parts: MatchPart[], aliases?: ReadonlyMap<string, string>): Suggestion | null {
  const learned = aliases?.get(aliasKey(description));
  const known = learned ? parts.find((p) => p.id === learned) : undefined;
  if (known) return { partId: known.id, name: known.name, confidence: 98 };
  const text = compact(description);
  const words = new Set(tokens(description));
  let best: Suggestion | null = null;
  for (const p of parts) {
    let score = 0;
    const no = p.partNo ? compact(p.partNo) : "";
    if (no.length >= 3 && text.includes(no)) score = 95;
    else {
      const mine = tokens(p.name);
      if (mine.length === 0 || words.size === 0) continue;
      const shared = mine.filter((t) => words.has(t)).length;
      score = Math.round((shared / new Set([...mine, ...words]).size) * 100);
    }
    if (score >= 50 && (!best || score > best.confidence)) best = { partId: p.id, name: p.name, confidence: Math.min(score, 99) };
  }
  return best;
}
