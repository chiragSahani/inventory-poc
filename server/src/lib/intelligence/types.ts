export type Abc = "A" | "B" | "C";
export type MovementClass = "fast" | "slow" | "dead";

export interface Move {
  qty: number;
  type: string;
  created_at: Date;
  unit_cost?: number | null;
}

export const DAY_MS = 86_400_000;
