import type { Task } from '@/domain/types';

/** A worksheet reduced to plain values: numbers (incl. Excel date serials), strings, booleans. */
export interface Grid {
  headers: unknown[];
  rows: { rowNumber: number; cells: unknown[]; fills?: (string | undefined)[] }[];
  /** 0-based sheet column of cells[0] (for cell references such as "N12"). */
  colOffset?: number;
  /** Conditional-formatting ranges on the sheet (reported, not evaluated). */
  conditionalFormatting?: string[];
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
  | 'status'
  /** CMC state can't be determined (later steps but no CMC date, or In-Process with nothing recorded). Supervisor only. */
  | 'cmc'
  /** Deliverable cell colour/value not recognised. */
  | 'deliverable';

export type ReviewValueKind = 'date' | 'step' | 'division' | 'assignee' | 'status' | 'month' | 'number' | 'yesNoNA' | 'text' | 'deliverableStatus';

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

export interface DeliverableCellFinding {
  row: number;
  cell: string;
  appId: string;
  productName: string;
  type: string;
  color?: string;
  family?: string;
  status?: string;
}

/** How deliverable cells were read: colours → statuses, plus everything that needs a human look. */
export interface DeliverableImportReport {
  cellsRead: number;
  byStatus: Record<string, number>;
  /** Read from the app's explicit status column (wins over colour). */
  explicit: number;
  /** Shade close to a workbook colour: mapped, but please confirm. */
  approximate: DeliverableCellFinding[];
  /** Colour not in the workbook legend: status left unset, colour kept for export. */
  unknown: DeliverableCellFinding[];
  /** A quantity without any fill colour: status not indicated. */
  uncoloredCount: number;
  uncolored: string[];
  /** Conditional formatting touching deliverable columns: colours it produces are NOT read. */
  conditionalFormatting: string[];
  /** Status-column parts that couldn't be read. */
  statusColumnProblems: DeliverableCellFinding[];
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
  deliverables?: DeliverableImportReport;
}

export interface ImportResult {
  tasks: Task[];
  report: ImportReport;
}
