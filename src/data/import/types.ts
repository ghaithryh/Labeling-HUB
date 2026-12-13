import type { Task } from '@/domain/types';

/** A worksheet reduced to plain values: numbers (incl. Excel date serials), strings, booleans. */
export interface Grid {
  headers: unknown[];
  rows: { rowNumber: number; cells: unknown[] }[];
}

export interface AutoFix {
  category: string;
  column: string;
  from: string;
  to: string;
  count: number;
  rows: number[];
}

export type ReviewKind =
  | 'swap'
  | 'invalid-date'
  | 'division'
  | 'assignee'
  | 'missing-deadline'
  | 'unparsed'
  | 'status';

export type ReviewValueKind = 'date' | 'step' | 'division' | 'assignee' | 'status' | 'month' | 'number' | 'yesNoNA' | 'text';

export interface ReviewItem {
  id: string;
  appId: string;
  row?: number;
  productName: string;
  field: string;
  column: string;
  kind: ReviewKind;
  valueKind: ReviewValueKind;
  /** What the cell held, as text. */
  original: string;
  /** Value to store in `field` when accepted (already typed: ISODate, Step, enum…). */
  suggestion?: unknown;
  suggestionLabel?: string;
  message: string;
  resolved?: 'accepted' | 'kept' | 'edited';
}

export interface ImportReport {
  fileName?: string;
  sheetName: string;
  importedAt: string;
  rowsRead: number;
  rowsImported: number;
  skippedRows: { row: number; reason: string }[];
  autoFixes: AutoFix[];
  review: ReviewItem[];
  unknownColumns: string[];
  missingColumns: string[];
  byAssignee: Record<string, number>;
  byStatus: Record<string, number>;
}

export interface ImportResult {
  tasks: Task[];
  report: ImportReport;
}
