// Builds the plan sheet for export: same sheet name, columns A–AL in the same order with the same
// headers, real Excel dates (dd/mm/yyyy), status cells filled with the team's colour code, and an
// extra column AM "App ID". Works with any SheetJS-compatible module that supports cell styles
// (xlsx-js-style), so it runs in the browser and in tests.
import { isoToExcelSerial } from '@/domain/dates';
import { deriveStage } from '@/domain/stage';
import type { DocKey, Status, Task } from '@/domain/types';
import { DELIVERABLE_FILL, deliverableStatusText } from '@/domain/deliverables';
import { APP_ID_HEADER, COLUMNS, DELIVERABLE_STATUS_HEADER, PLAN_SHEET_NAME, type ColumnDef } from '../columns';
import { classifyFill } from '../import/colors';
import { NOTES_MARKER, ROUNDS_MARKER, encodeCycles, encodeThread, joinBlock } from '../embedded';
import { formatMonth } from '../import/clean';

type XLSXLike = typeof import('xlsx');

export interface CellSpec {
  t: 's' | 'n';
  v: string | number;
  z?: string;
  s?: Record<string, unknown>;
}

/** The team's Excel colour code. */
export const EXCEL_COLORS = {
  completed: '92D050',
  pendingFeedback: 'FA43CF',
  droppedOrHold: 'FFC000',
  alreadyFulfilled: '00B0F0',
  mockupUpload: 'FFFF00',
} as const;

export function statusFill(task: Pick<Task, 'status' | 'm'>): string | undefined {
  const s: Status = task.status;
  if (s === 'Completed') return EXCEL_COLORS.completed;
  if (s === 'Dropped' || s === 'Completed - Dropped' || s === 'On-hold' || s === 'Completed - On hold') return EXCEL_COLORS.droppedOrHold;
  if (s === 'Already Fulfilled') return EXCEL_COLORS.alreadyFulfilled;
  const { stage } = deriveStage(task);
  if (stage === 'Completed') return EXCEL_COLORS.completed;
  if (stage === 'Awaiting SR' || stage === 'Awaiting PV' || stage === 'Awaiting SR & PV') return EXCEL_COLORS.pendingFeedback;
  if (stage === 'Awaiting upload') return EXCEL_COLORS.mockupUpload;
  return undefined;
}

/**
 * Fill for a deliverable cell: the canonical colour for its tracked status. When the imported
 * colour already meant that status it is kept as-is (so close shades survive a round trip);
 * an unrecognised imported colour with no tracked status is written back unchanged.
 */
export function deliverableFill(task: Pick<Task, 'dl' | 'raw'>, key: DocKey): string | undefined {
  const d = task.dl?.[key];
  if (d) {
    if (d.colorRaw && classifyFill(d.colorRaw).status === d.status) return d.colorRaw;
    return DELIVERABLE_FILL[d.status];
  }
  const raw = task.raw?.[`fill.docs.${key}`];
  return typeof raw === 'string' ? raw : undefined;
}

const DATE_FMT = 'dd/mm/yyyy';
const dateCell = (iso: string): CellSpec => ({ t: 'n', v: isoToExcelSerial(iso), z: DATE_FMT, s: { numFmt: DATE_FMT } });
const textCell = (v: string): CellSpec => ({ t: 's', v });

function rawCell(v: unknown): CellSpec | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return { t: 'n', v };
  return textCell(String(v));
}

function get(task: Task, field: string): unknown {
  const [head, sub] = field.split('.');
  const container = (task as unknown as Record<string, unknown>)[head];
  if (sub === undefined) return container;
  return (container as Record<string, unknown> | undefined)?.[sub];
}

export function cellFor(task: Task, c: ColumnDef): CellSpec | undefined {
  const raw = task.raw?.[c.field];
  const value = get(task, c.field);
  const empty = value == null || value === '' || (Array.isArray(value) && value.length === 0);
  if (empty && raw !== undefined) return rawCell(raw);
  switch (c.kind) {
    case 'countries':
      return task.countries.length ? textCell(task.countries.join(', ')) : undefined;
    case 'month':
      return task.month ? textCell(formatMonth(task.month)) : undefined;
    case 'date':
      return typeof value === 'string' && value ? dateCell(value) : undefined;
    case 'doc': {
      const cell = raw !== undefined && !value ? rawCell(raw) : typeof value === 'number' && value > 0 ? ({ t: 'n', v: value } as CellSpec) : undefined;
      const fill = deliverableFill(task, c.field.slice(5) as DocKey);
      if (!fill) return cell;
      // A fill with no value still needs a cell to carry the colour.
      const out: CellSpec = cell ?? { t: 's', v: '' };
      out.s = { ...(out.s ?? {}), fill: { patternType: 'solid', fgColor: { rgb: fill } } };
      return out;
    }
    case 'milestone': {
      const step = value as { date?: string; tag?: string } | undefined;
      if (step?.date) return dateCell(step.date);
      if (step?.tag) return textCell(step.tag);
      return undefined;
    }
    case 'status': {
      const fill = statusFill(task);
      const cell = textCell(task.status);
      if (fill) cell.s = { fill: { patternType: 'solid', fgColor: { rgb: fill } } };
      return cell;
    }
    case 'text': {
      if (c.field === 'notes') {
        const v = joinBlock(task.notes, NOTES_MARKER, encodeThread(task.thread));
        return v ? textCell(v) : undefined;
      }
      if (c.field === 'comments') {
        const v = joinBlock(task.comments, ROUNDS_MARKER, encodeCycles(task.cycles));
        return v ? textCell(v) : undefined;
      }
      if (c.field === 'priority' && typeof value === 'string' && /^\d+$/.test(value)) return { t: 'n', v: Number(value) };
      return empty ? undefined : textCell(String(value));
    }
    default:
      return empty ? undefined : textCell(String(value));
  }
}

export function extraColumns(tasks: Task[]): string[] {
  const set = new Set<string>();
  for (const t of tasks) for (const k of Object.keys(t.raw ?? {})) if (k.startsWith('col:')) set.add(k.slice(4));
  return [...set];
}

const HEADER_STYLE = {
  font: { bold: true, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: '1F2A44' } },
  alignment: { vertical: 'center', wrapText: true },
};

export function buildPlanSheet(XLSX: XLSXLike, tasks: Task[]): import('xlsx').WorkSheet {
  const extras = extraColumns(tasks);
  const withDl = tasks.some((t) => t.dl && Object.keys(t.dl).length);
  // Explicit, machine-readable status column (after App ID) so statuses survive without relying on colour.
  const headers = [...COLUMNS.map((c) => c.header), APP_ID_HEADER, ...(withDl ? [DELIVERABLE_STATUS_HEADER] : []), ...extras];
  const extraStart = COLUMNS.length + 1 + (withDl ? 1 : 0);
  const ws: import('xlsx').WorkSheet = {};
  headers.forEach((h, ci) => {
    ws[XLSX.utils.encode_cell({ r: 0, c: ci })] = { t: 's', v: h, s: HEADER_STYLE } as import('xlsx').CellObject;
  });
  tasks.forEach((task, ri) => {
    const r = ri + 1;
    COLUMNS.forEach((c, ci) => {
      const cell = cellFor(task, c);
      if (cell) ws[XLSX.utils.encode_cell({ r, c: ci })] = cell as import('xlsx').CellObject;
    });
    ws[XLSX.utils.encode_cell({ r, c: COLUMNS.length })] = { t: 's', v: task.appId } as import('xlsx').CellObject;
    if (withDl) {
      const text = deliverableStatusText(task);
      if (text) ws[XLSX.utils.encode_cell({ r, c: COLUMNS.length + 1 })] = { t: 's', v: text } as import('xlsx').CellObject;
    }
    extras.forEach((h, ei) => {
      const cell = rawCell(task.raw?.[`col:${h}`]);
      if (cell) ws[XLSX.utils.encode_cell({ r, c: extraStart + ei })] = cell as import('xlsx').CellObject;
    });
  });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(tasks.length, 1), c: headers.length - 1 } });
  ws['!cols'] = headers.map((h, i) => {
    const kind = COLUMNS[i]?.kind;
    const wch = i === 1 ? 34 : kind === 'date' || kind === 'milestone' ? 13 : kind === 'doc' ? 7 : Math.min(Math.max(String(h).length, 10), 26);
    return { wch };
  });
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: tasks.length, c: headers.length - 1 } }) };
  return ws;
}

export function buildPlanWorkbook(XLSX: XLSXLike, tasks: Task[], sheetName = PLAN_SHEET_NAME): import('xlsx').WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildPlanSheet(XLSX, tasks), sheetName);
  return wb;
}

/** Sort tasks back into their original row order (new tasks at the end). */
export function sortForExport(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => (a.sourceRow ?? 1e9) - (b.sourceRow ?? 1e9) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
}
