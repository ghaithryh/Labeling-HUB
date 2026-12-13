import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sheetToGrid } from '@/data/import/parse';
import { cleanGrid } from '@/data/import/clean';
import { PLAN_SHEET_NAME } from '@/data/columns';

export const TODAY = '2026-12-13';
export const FIXTURE = resolve(__dirname, '../fixtures/sample-plan.xlsx');

export function importBuffer(buf: Uint8Array | Buffer, sheet = PLAN_SHEET_NAME) {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const grid = sheetToGrid(XLSX, wb.Sheets[sheet]);
  return cleanGrid(grid, { today: TODAY, sheetName: sheet, now: '2026-12-13T08:00:00.000Z' });
}

export function importFixture() {
  return importBuffer(readFileSync(FIXTURE));
}
