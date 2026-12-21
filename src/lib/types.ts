export type ProfileKind =
  | 'importe'
  | 'cantidad'
  | 'porcentaje'
  | 'fecha'
  | 'identificador'
  | 'numero'
  | 'texto';

export type DecisionStatus = 'convertir' | 'protegida' | 'dudosa';
export type ValueKind = 'numero' | 'porcentaje' | 'moneda' | 'fecha';
export type Locale = 'es-ES' | 'en-US';

export interface CellChange {
  id: string;
  sheet: string;
  address: string;
  row: number;
  col: number;
  header: string;
  profile: ProfileKind;
  status: DecisionStatus;
  kind: ValueKind;
  before: string;
  after: string;
  reason: string;
  /** Número ya interpretado, o fecha en ISO (UTC) cuando kind es 'fecha'. */
  value: number | string;
  /** Formato numérico de Excel que se aplicará a la celda reparada. */
  format: string;
}

export interface ColumnProfile {
  sheet: string;
  col: number;
  header: string;
  profile: ProfileKind;
  locale: Locale | 'mixto' | '—';
  textCells: number;
  numericCells: number;
  /** Suma de las celdas que ya son número de verdad (lo que Excel suma hoy). */
  existingTotal: number;
  hasNumeric: boolean;
}

export interface SheetAnalysis {
  name: string;
  rows: number;
  cols: number;
  columns: ColumnProfile[];
}

export interface Analysis {
  fileName: string;
  sourceKind: 'xlsx' | 'texto';
  encoding?: string;
  delimiter?: string;
  sheets: SheetAnalysis[];
  changes: CellChange[];
  counts: { convertir: number; protegida: number; dudosa: number };
  warnings: string[];
}

export interface ProgressInfo {
  phase: string;
  pct: number;
}

export type ProgressFn = (info: ProgressInfo) => void;
