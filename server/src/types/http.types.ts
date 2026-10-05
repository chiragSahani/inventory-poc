export type ErrorDetails = Record<string, number | string[]>;

export interface ErrorBody {
  code: string;
  message: string;
}

export interface Meta {
  page: number;
  limit: number;
  total: number;
  /** Request counts per tab, ignoring search and filters. */
  totals?: Record<string, number>;
  /** Names that can be picked in a "mechanic" filter. */
  mechanics?: string[];
  oldestOrderedAt?: string | null;
  suppliers?: string[];
  mailbox?: { connected: boolean; lastCheckedAt: string | null; configured?: boolean; error?: string | null };
  /** Which ABC classes are due for a count. */
  due?: { abc: string; cadenceDays: number; lastCountAt: string | null; due: boolean }[];
}
