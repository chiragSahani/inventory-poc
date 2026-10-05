export type LabelSizeKey = "50x25" | "38x25" | "75x50";

export interface LabelSize {
  key: LabelSizeKey;
  label: string;
  /** Millimetres, for the paper size the browser prints on. */
  width: number;
  height: number;
}

export const LABEL_SIZES: readonly LabelSize[] = [
  { key: "50x25", label: "50 × 25 mm", width: 50, height: 25 },
  { key: "38x25", label: "38 × 25 mm", width: 38, height: 25 },
  { key: "75x50", label: "75 × 50 mm", width: 75, height: 50 },
];

const STORAGE_KEY = "labelSize";

export const sizeOf = (key: string | null | undefined): LabelSize => LABEL_SIZES.find((s) => s.key === key) ?? (LABEL_SIZES[0] as LabelSize);

// The printer is on this computer, so the choice is kept in this browser, not on the person's account.
export function getLabelSize(): LabelSize {
  try {
    return sizeOf(localStorage.getItem(STORAGE_KEY));
  } catch {
    return sizeOf(null);
  }
}

export function setLabelSize(key: LabelSizeKey): void {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
}
