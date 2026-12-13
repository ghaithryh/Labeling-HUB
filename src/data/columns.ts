// The labeling plan's column layout (sheet "Branded - Plan of 2026-H2"), columns A–AL.
// Headers are kept EXACTLY as in the workbook — typos and trailing spaces included — so an
// exported file looks identical to the original. Import matches on a normalised header.

export type ColumnKind =
  | 'text'
  | 'countries'
  | 'submissionType'
  | 'division'
  | 'raPerson'
  | 'assignee'
  | 'month'
  | 'date'
  | 'doc'
  | 'status'
  | 'yes'
  | 'yesNoNA'
  | 'milestone';

export interface ColumnDef {
  col: string;
  header: string;
  field: string;
  kind: ColumnKind;
}

export const PLAN_SHEET_NAME = 'Branded - Plan of 2026-H2';
export const PLAN_YEAR = 2026;
export const APP_ID_HEADER = 'App ID';
/** Explicit per-deliverable status column written by the app (after App ID). Excel-sync friendly. */
export const DELIVERABLE_STATUS_HEADER = 'Deliverable status (Labeling Hub)';

/** 0-based column index → letters ("A", "N", "AM"). */
export function colLetter(i: number): string {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export const COLUMNS: ColumnDef[] = [
  { col: 'A', header: 'Product no.', field: 'productNo', kind: 'text' },
  { col: 'B', header: 'Product name ', field: 'productName', kind: 'text' },
  { col: 'C', header: 'Country', field: 'countries', kind: 'countries' },
  { col: 'D', header: 'Type of submission', field: 'submissionType', kind: 'submissionType' },
  { col: 'E', header: 'RA Division ', field: 'raDivision', kind: 'division' },
  { col: 'F', header: 'RA person', field: 'raPerson', kind: 'raPerson' },
  { col: 'G', header: 'Labeling person', field: 'assignee', kind: 'assignee' },
  { col: 'H', header: 'Month of Labelling tasks ', field: 'month', kind: 'month' },
  { col: 'I', header: 'Prioirites', field: 'priority', kind: 'text' },
  { col: 'J', header: 'Request date', field: 'requestDate', kind: 'date' },
  { col: 'K', header: 'Deadline', field: 'deadline', kind: 'date' },
  { col: 'L', header: 'Actual date', field: 'actualDate', kind: 'date' },
  { col: 'M', header: 'Completion date', field: 'completionDate', kind: 'date' },
  { col: 'N', header: 'SPC', field: 'docs.spc', kind: 'doc' },
  { col: 'O', header: 'PIL', field: 'docs.pil', kind: 'doc' },
  { col: 'P', header: 'aPIL', field: 'docs.apil', kind: 'doc' },
  { col: 'Q', header: 'Designed PIL', field: 'docs.designedPil', kind: 'doc' },
  { col: 'R', header: 'Box/label', field: 'docs.box', kind: 'doc' },
  { col: 'S', header: 'JL', field: 'docs.jl', kind: 'doc' },
  { col: 'T', header: 'TF', field: 'docs.tf', kind: 'doc' },
  { col: 'U', header: 'Status', field: 'status', kind: 'status' },
  { col: 'V', header: 'Archived (Yes/No) ', field: 'archived', kind: 'yes' },
  { col: 'W', header: 'Braille (Yes/No)', field: 'braille', kind: 'yesNoNA' },
  { col: 'X', header: 'Qr Code (Yes/No) ', field: 'qrCode', kind: 'yesNoNA' },
  { col: 'Y', header: 'CMC date (intial preparation, and effective)', field: 'm.cmcReceived', kind: 'milestone' },
  { col: 'Z', header: 'mockup request sent to design for creations', field: 'm.designRequested', kind: 'milestone' },
  { col: 'AA', header: 'Mockup completion date (first time sent from design)', field: 'm.mockupReceived', kind: 'milestone' },
  { col: 'AB', header: 'Date sent to SR', field: 'm.srSent', kind: 'milestone' },
  { col: 'AC', header: 'SR ', field: 'm.srReceived', kind: 'milestone' },
  { col: 'AD', header: 'Date sent to PV', field: 'm.pvSent', kind: 'milestone' },
  { col: 'AE', header: 'PV', field: 'm.pvReceived', kind: 'milestone' },
  { col: 'AF', header: 'Sent to design for upload', field: 'm.uploadRequested', kind: 'milestone' },
  { col: 'AG', header: 'Mockup upload date (completed from Design and Labelling)', field: 'm.uploaded', kind: 'milestone' },
  { col: 'AH', header: 'Time required from start to end (approval date on Veeva)', field: 'veevaTime', kind: 'text' },
  { col: 'AI', header: 'CMC mistakes', field: 'cmcMistakes', kind: 'text' },
  { col: 'AJ', header: 'Notes ', field: 'notes', kind: 'text' },
  { col: 'AK', header: 'Comments', field: 'comments', kind: 'text' },
  { col: 'AL', header: 'Adds on/DL', field: 'addsOn', kind: 'text' },
];

/** trim, lowercase, collapse whitespace (incl. non-breaking spaces). */
export function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .replace(/[  -​  　]/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function columnLabel(field: string): string {
  return COLUMNS.find((c) => c.field === field)?.header.trim() ?? field;
}
