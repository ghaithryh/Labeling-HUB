// Safe Excel writes through the Graph workbook API. A row is located by its permanent App ID
// (never by position), and only the cells the app owns and that actually changed are written,
// in contiguous single-row ranges. Neighbouring cells are never part of a write.
import { COLUMNS, colLetter } from '@/data/columns';
import { DELIVERABLE_FILL } from '@/domain/deliverables';
import { DOC_KEYS, type DeliverableStatus, type DocKey } from '@/domain/types';

export interface RangeWrite {
  /** e.g. "'Branded - Plan of 2026-H2'!N12:O12" */
  address: string;
  values: unknown[][];
}

export interface FillWrite {
  address: string;
  /** Graph: PATCH .../range(address='N12')/format/fill { color } — or clear() when null. */
  color: string | null;
}

export function quoteSheet(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

/** Find the 1-based sheet row of a record by App ID in the App ID column values (header excluded). */
export function rowOfAppId(appIdColumnValues: unknown[], appId: string): number | null {
  const matches: number[] = [];
  appIdColumnValues.forEach((v, i) => {
    if (String(v ?? '').trim() === appId) matches.push(i + 2);
  });
  // Duplicate App IDs in the sheet are a data problem: refuse to guess.
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Build row writes for changed cells only. `changes` maps 0-based column index → new value.
 * Consecutive columns are grouped into one range; gaps start a new range, so unchanged
 * neighbouring cells are never written.
 */
export function buildRowWrites(sheet: string, row: number, changes: Map<number, unknown>): RangeWrite[] {
  const cols = [...changes.keys()].sort((a, b) => a - b);
  const out: RangeWrite[] = [];
  let start = -1;
  let prev = -2;
  let vals: unknown[] = [];
  const flush = () => {
    if (start < 0) return;
    const end = prev;
    const addr = start === end ? `${colLetter(start)}${row}` : `${colLetter(start)}${row}:${colLetter(end)}${row}`;
    out.push({ address: `${quoteSheet(sheet)}!${addr}`, values: [vals] });
  };
  for (const c of cols) {
    if (c !== prev + 1) {
      flush();
      start = c;
      vals = [];
    }
    vals.push(changes.get(c) ?? '');
    prev = c;
  }
  flush();
  return out;
}

const DOC_COL = new Map(DOC_KEYS.map((k) => [k, COLUMNS.findIndex((c) => c.field === `docs.${k}`)]));

/** Deliverable status colours to apply (Graph formats cells one range at a time). */
export function deliverableFillWrites(
  sheet: string,
  row: number,
  before: Partial<Record<DocKey, DeliverableStatus>>,
  after: Partial<Record<DocKey, DeliverableStatus>>,
): FillWrite[] {
  const out: FillWrite[] = [];
  for (const k of DOC_KEYS) {
    if (before[k] === after[k]) continue;
    const col = DOC_COL.get(k)!;
    const status = after[k];
    out.push({ address: `${quoteSheet(sheet)}!${colLetter(col)}${row}`, color: status ? `#${DELIVERABLE_FILL[status] ?? 'FFFFFF'}` : null });
  }
  return out;
}

/** Status-column change detection: Graph can't tell us a fill changed, so compare snapshots. */
export function changedRows(prev: Map<string, string>, next: Map<string, string>): string[] {
  const out: string[] = [];
  for (const [id, text] of next) if (prev.get(id) !== text) out.push(id);
  return out;
}
