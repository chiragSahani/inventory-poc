export interface YMD {
  y: number;
  m: number;
  d: number;
}

export interface RegisterDateColumn {
  index: number;
  letter: string;
  header: string;
  ymd: YMD;
}

export interface RegisterLayout {
  headerRow: number;
  srCol: number;
  nameCol: number;
  partNoCol: number | null;
  qtyCol: number;
  finalCol: number;
  dateCols: RegisterDateColumn[];
  warnings: string[];
}

export interface RegisterMove {
  qty: number;
  at: Date;
}

export interface RegisterRow {
  row: number;
  sr: number | null;
  sku: string;
  name: string;
  partNo?: string;
  opening: number;
  moves: RegisterMove[];
  finalValue: number | null;
  computed: number;
  errors: string[];
  warnings: string[];
}

export interface RegisterPartLine {
  row: number;
  sku: string;
  name: string;
  moves: number;
}

export interface RegisterConflict {
  row: number;
  sku: string;
  name: string;
  existingName: string;
}

export interface RegisterMismatch {
  row: number;
  sku: string;
  name: string;
  opening: number;
  moves: number;
  final: number;
}

export interface RegisterReport {
  dryRun: boolean;
  headerRow: number;
  dateColumns: string[];
  created: RegisterPartLine[];
  existing: RegisterPartLine[];
  conflicts: RegisterConflict[];
  mismatches: RegisterMismatch[];
  rowErrors: { row: number; message: string }[];
  warnings: string[];
  movesCreated: number;
}
