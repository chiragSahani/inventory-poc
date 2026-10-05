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

const tokens = (s: string): string[] =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP.has(t));

const compact = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Guesses which part an invoice line is. A part number found in the text is a near-certain match;
 * otherwise the share of shared words decides. Anything under 50 is not offered.
 */
export function suggestPart(description: string, parts: MatchPart[]): Suggestion | null {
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
