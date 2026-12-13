// Reads an .xlsx in the browser with SheetJS and reduces a sheet to a plain Grid.
// Nothing leaves the device.
import type { WorkBook, WorkSheet } from 'xlsx';
import { PLAN_SHEET_NAME, normalizeHeader } from '../columns';
import { cleanGrid, type CleanOptions } from './clean';
import type { Grid, ImportResult } from './types';

type XLSXModule = typeof import('xlsx');
let xlsxPromise: Promise<XLSXModule> | null = null;
export function loadXLSX(): Promise<XLSXModule> {
  xlsxPromise ??= import('xlsx');
  return xlsxPromise;
}

export async function readWorkbook(data: ArrayBuffer | Uint8Array): Promise<WorkBook> {
  const XLSX = await loadXLSX();
  // Data Validation extensions in the real workbook may trigger SheetJS warnings — harmless.
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    return XLSX.read(data, { type: 'array', cellDates: false, cellNF: false, cellStyles: false, dense: false });
  } finally {
    console.warn = origWarn;
  }
}

/** Picks the plan sheet: exact name, then normalised name, else null (caller asks the user). */
export function findPlanSheet(sheetNames: string[]): string | null {
  if (sheetNames.includes(PLAN_SHEET_NAME)) return PLAN_SHEET_NAME;
  const target = normalizeHeader(PLAN_SHEET_NAME);
  return sheetNames.find((n) => normalizeHeader(n) === target) ?? null;
}

export function sheetToGrid(XLSX: XLSXModule, ws: WorkSheet): Grid {
  const ref = ws['!ref'];
  if (!ref) return { headers: [], rows: [] };
  const range = XLSX.utils.decode_range(ref);
  const value = (r: number, c: number): unknown => {
    const cell = ws[XLSX.utils.encode_cell({ r, c })];
    if (!cell) return undefined;
    if (cell.t === 'e') return cell.w ?? '#ERROR';
    if (cell.t === 'z') return undefined;
    if (cell.t === 'd') return cell.v instanceof Date ? cell.v : String(cell.v);
    return cell.v;
  };
  const headers: unknown[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) headers.push(value(range.s.r, c));
  // Trim trailing empty header columns
  while (headers.length && (headers[headers.length - 1] == null || String(headers[headers.length - 1]).trim() === '')) headers.pop();
  const width = Math.max(headers.length, 1);
  const rows: Grid['rows'] = [];
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const cells: unknown[] = [];
    let any = false;
    for (let c = range.s.c; c < range.s.c + width; c++) {
      const v = value(r, c);
      if (v != null && v !== '') any = true;
      cells.push(v);
    }
    if (any) rows.push({ rowNumber: r + 1, cells });
  }
  return { headers, rows };
}

export async function importWorkbookSheet(wb: WorkBook, sheetName: string, opts: CleanOptions = {}): Promise<ImportResult> {
  const XLSX = await loadXLSX();
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`Sheet "${sheetName}" not found`);
  const grid = sheetToGrid(XLSX, ws);
  return cleanGrid(grid, { ...opts, sheetName });
}
