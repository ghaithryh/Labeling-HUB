// Reads an .xlsx in the browser with SheetJS and reduces a sheet to a plain Grid.
// Nothing leaves the device.
import type { WorkBook, WorkSheet } from 'xlsx';
import { PLAN_SHEET_NAME, normalizeHeader } from '../columns';
import { cleanGrid, type CleanOptions } from './clean';
import type { Grid, ImportResult } from './types';
import { conditionalFormattingRanges, fillOf } from './colors';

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
    // cellStyles: read fill colours (deliverable statuses). bookFiles: keep the raw sheet XML so
    // conditional formatting can be reported. Nothing leaves the browser.
    return XLSX.read(data, { type: 'array', cellDates: false, cellNF: false, cellStyles: true, bookFiles: true, dense: false });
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
    const fills: (string | undefined)[] = [];
    let any = false;
    let anyFill = false;
    for (let c = range.s.c; c < range.s.c + width; c++) {
      const v = value(r, c);
      if (v != null && v !== '') any = true;
      cells.push(v);
      const f = fillOf(ws[XLSX.utils.encode_cell({ r, c })]?.s);
      if (f) anyFill = true;
      fills.push(f);
    }
    if (any) rows.push(anyFill ? { rowNumber: r + 1, cells, fills } : { rowNumber: r + 1, cells });
  }
  return { headers, rows, colOffset: range.s.c };
}

export async function importWorkbookSheet(wb: WorkBook, sheetName: string, opts: CleanOptions = {}): Promise<ImportResult> {
  const XLSX = await loadXLSX();
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`Sheet "${sheetName}" not found`);
  const grid = sheetToGrid(XLSX, ws);
  grid.conditionalFormatting = sheetConditionalFormatting(wb, sheetName);
  return cleanGrid(grid, { ...opts, sheetName });
}

type FileEntry = { content?: Uint8Array | string };
function fileText(wb: WorkBook, path: string): string | undefined {
  const files = (wb as unknown as { files?: Record<string, FileEntry> }).files;
  const f = files?.[path] ?? files?.['/' + path];
  if (!f?.content) return undefined;
  return typeof f.content === 'string' ? f.content : new TextDecoder().decode(f.content);
}

/** Conditional-formatting ranges of one sheet, resolved through workbook.xml and its rels. */
export function sheetConditionalFormatting(wb: WorkBook, sheetName: string): string[] {
  try {
    const book = fileText(wb, 'xl/workbook.xml');
    const rels = fileText(wb, 'xl/_rels/workbook.xml.rels');
    if (!book || !rels) return [];
    const esc = sheetName.replace(/&/g, '&amp;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rid = new RegExp(`<sheet[^>]*name="${esc}"[^>]*r:id="([^"]+)"`).exec(book)?.[1] ?? new RegExp(`<sheet[^>]*r:id="([^"]+)"[^>]*name="${esc}"`).exec(book)?.[1];
    if (!rid) return [];
    const target = new RegExp(`<Relationship[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1];
    if (!target) return [];
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = fileText(wb, path);
    return xml ? conditionalFormattingRanges(xml) : [];
  } catch {
    return [];
  }
}
