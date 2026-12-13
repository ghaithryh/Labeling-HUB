// The cleaner: turns raw worksheet values into Tasks, auto-fixing known quirks and sending
// anything uncertain to the "Needs your review" queue. Nothing is silently dropped: any value
// the app doesn't understand is kept in task.raw and exported unchanged.
import { formatDate, todayISO } from '@/domain/dates';
import { deriveStage, isFinished } from '@/domain/stage';
import { CMC_AMBIGUITY_MESSAGE, cmcAmbiguity } from '@/domain/lifecycle';
import {
  DOC_KEYS,
  DOC_LABELS,
  MEMBERS,
  MONTH_NAMES,
  RA_DIVISIONS,
  STATUSES,
  emptyDocs,
  type Deliverable,
  type DocKey,
  type ISODate,
  type Member,
  type MilestoneKey,
  type RADivision,
  type Status,
  type Step,
  type Task,
  type YesNoNA,
} from '@/domain/types';
import { makeAppId, hashString } from '../appId';
import { APP_ID_HEADER, COLUMNS, DELIVERABLE_STATUS_HEADER, PLAN_YEAR, colLetter, normalizeHeader, type ColumnDef } from '../columns';
import { parseDeliverableStatusText } from '@/domain/deliverables';
import { classifyFill, rangeTouchesColumn } from './colors';
import { NOTES_MARKER, ROUNDS_MARKER, decodeCycles, decodeThread, splitBlock } from '../embedded';
import {
  COUNTRY_ALIASES,
  DIVISION_ALIASES,
  DIVISION_SUGGESTIONS,
  KNOWN_COUNTRIES,
  RA_PERSON_ALIASES,
  SUBMISSION_TYPE_ALIASES,
  aliasKey,
  deriveRaAliases,
} from './aliases';
import { detectDateSwaps, type DateFieldKey, type DateFields } from './dateSwap';
import { parseDateCell, parseTag } from './dates';
import type { AutoFix, DeliverableCellFinding, DeliverableImportReport, Grid, ImportResult, ReviewItem, ReviewValueKind } from './types';

export interface CleanOptions {
  today?: ISODate;
  planYear?: number;
  sheetName?: string;
  fileName?: string;
  now?: string;
}

const SPACE_RE = /[   -​  　﻿]/g;

/** Single-line clean: NBSP → space, trim, collapse runs of spaces. */
export function cleanLine(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).replace(SPACE_RE, ' ').replace(/[ \t]+/g, ' ').trim();
  return s === '' ? undefined : s;
}

/** Multi-line clean for notes: NBSP → space, trim ends, keep internal line breaks. */
export function cleanMultiline(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).replace(SPACE_RE, ' ').replace(/\r\n/g, '\n').trim();
  return s === '' ? undefined : s;
}

const STATUS_LOOKUP = new Map(STATUSES.map((s) => [s.toLowerCase().replace(/[\s-]+/g, ''), s]));
export function normalizeStatus(s: string): Status | undefined {
  return STATUS_LOOKUP.get(s.toLowerCase().replace(/[\s-]+/g, ''));
}

const DIVISION_LOOKUP = new Map(RA_DIVISIONS.map((d) => [d.toLowerCase().replace(/\s+/g, ''), d]));
export function normalizeDivision(s: string): RADivision | undefined {
  const alias = DIVISION_ALIASES[aliasKey(s)];
  if (alias) return alias as RADivision;
  return DIVISION_LOOKUP.get(s.toLowerCase().replace(/\s+/g, ''));
}

const COUNTRY_LOOKUP = new Map(KNOWN_COUNTRIES.map((c) => [c.toLowerCase(), c]));
export function normalizeCountry(s: string): string {
  const k = aliasKey(s);
  return COUNTRY_ALIASES[k] ?? COUNTRY_LOOKUP.get(k) ?? s;
}

export function splitCountries(s: string): string[] {
  return s
    .split(/[,;]+/)
    .map((c) => c.trim())
    .filter(Boolean);
}

export function normalizeSubmissionType(s: string): string {
  return SUBMISSION_TYPE_ALIASES[aliasKey(s)] ?? s;
}

export function normalizeRaPerson(s: string, derived: Record<string, string> = {}): string {
  const k = aliasKey(s);
  return RA_PERSON_ALIASES[k] ?? derived[k] ?? s;
}

export function parseMonth(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12) return v;
  const s = cleanLine(v);
  if (!s) return undefined;
  const num = s.match(/^(\d{1,2})\b/);
  if (num && +num[1] >= 1 && +num[1] <= 12) return +num[1];
  const idx = MONTH_NAMES.findIndex((n) => s.toLowerCase().startsWith(n.slice(0, 3).toLowerCase()));
  return idx >= 0 ? idx + 1 : undefined;
}

export function formatMonth(m: number): string {
  return `${m} (${MONTH_NAMES[m - 1]})`;
}

function stringify(v: unknown): string {
  if (v == null) return '';
  return String(v);
}

function show(v: unknown): string {
  const s = stringify(v);
  return `"${s.replace(SPACE_RE, '·')}"`;
}

class FixCollector {
  private map = new Map<string, AutoFix>();
  add(category: string, column: string, from: string, to: string, row: number) {
    const key = `${category}§${column}§${from}§${to}`;
    const f = this.map.get(key);
    if (f) {
      f.count++;
      if (f.rows.length < 50) f.rows.push(row);
    } else this.map.set(key, { category, column, from, to, count: 1, rows: [row] });
  }
  /** Whitespace fixes are grouped per column with one example, to keep the report readable. */
  list(): AutoFix[] {
    const out: AutoFix[] = [];
    const ws = new Map<string, AutoFix>();
    for (const f of this.map.values()) {
      if (f.category === 'Extra spaces trimmed' || f.category === 'Blank cell cleared') {
        const key = `${f.category}§${f.column}`;
        const g = ws.get(key);
        if (g) {
          g.count += f.count;
          if (g.rows.length < 50) g.rows.push(...f.rows.slice(0, 50 - g.rows.length));
        } else ws.set(key, { ...f, rows: [...f.rows] });
      } else out.push(f);
    }
    return [...out.sort((a, b) => a.category.localeCompare(b.category) || b.count - a.count), ...ws.values()];
  }
}

const STEP_KEYS: Record<string, MilestoneKey> = {
  'm.cmcReceived': 'cmcReceived',
  'm.designRequested': 'designRequested',
  'm.mockupReceived': 'mockupReceived',
  'm.srSent': 'srSent',
  'm.srReceived': 'srReceived',
  'm.pvSent': 'pvSent',
  'm.pvReceived': 'pvReceived',
  'm.uploadRequested': 'uploadRequested',
  'm.uploaded': 'uploaded',
};

/** Maps each known column to its index in the sheet: by normalised header, then by position. */
export function mapColumns(headers: unknown[]): {
  index: Map<string, number>;
  appIdIndex: number;
  dlStatusIndex: number;
  unknown: { index: number; header: string }[];
  missing: string[];
} {
  const norm = headers.map(normalizeHeader);
  const index = new Map<string, number>();
  const used = new Set<number>();
  for (const c of COLUMNS) {
    const i = norm.indexOf(normalizeHeader(c.header));
    if (i >= 0 && !used.has(i)) {
      index.set(c.field, i);
      used.add(i);
    }
  }
  const missing: string[] = [];
  COLUMNS.forEach((c, pos) => {
    if (index.has(c.field)) return;
    // Positional fallback only if that position's header is empty or unmatched.
    if (pos < headers.length && !used.has(pos) && !COLUMNS.some((o) => normalizeHeader(o.header) === norm[pos])) {
      index.set(c.field, pos);
      used.add(pos);
      missing.push(`${c.header.trim()} (matched by position ${c.col})`);
    } else missing.push(c.header.trim());
  });
  const appIdIndex = norm.indexOf(normalizeHeader(APP_ID_HEADER));
  if (appIdIndex >= 0) used.add(appIdIndex);
  const dlStatusIndex = norm.indexOf(normalizeHeader(DELIVERABLE_STATUS_HEADER));
  if (dlStatusIndex >= 0) used.add(dlStatusIndex);
  const unknown: { index: number; header: string }[] = [];
  headers.forEach((h, i) => {
    if (!used.has(i) && normalizeHeader(h)) unknown.push({ index: i, header: String(h).trim() });
  });
  return { index, appIdIndex, dlStatusIndex, unknown, missing };
}

export function cleanGrid(grid: Grid, opts: CleanOptions = {}): ImportResult {
  const today = opts.today ?? todayISO();
  const planYear = opts.planYear ?? PLAN_YEAR;
  const now = opts.now ?? new Date().toISOString();
  const fixes = new FixCollector();
  const review: ReviewItem[] = [];
  const tasks: Task[] = [];
  const skippedRows: { row: number; reason: string }[] = [];
  const { index, appIdIndex, dlStatusIndex, unknown, missing } = mapColumns(grid.headers);
  const offset = grid.colOffset ?? 0;
  const dlReport: DeliverableImportReport = {
    cellsRead: 0,
    byStatus: {},
    explicit: 0,
    approximate: [],
    unknown: [],
    uncoloredCount: 0,
    uncolored: [],
    conditionalFormatting: (grid.conditionalFormatting ?? []).filter((r) =>
      DOC_KEYS.some((k) => index.has(`docs.${k}`) && rangeTouchesColumn(r, colLetter(index.get(`docs.${k}`)! + offset))),
    ),
    statusColumnProblems: [],
  };
  const dlFindings: { finding: DeliverableCellFinding; bucket: 'approximate' | 'unknown' | 'statusColumnProblems' }[] = [];
  const seenIds = new Set<string>();
  const raIndex = index.get('raPerson');
  const derivedRa = deriveRaAliases(raIndex == null ? [] : grid.rows.map((r) => String(r.cells[raIndex] ?? '')));

  for (const { rowNumber, cells, fills } of grid.rows) {
    const cell = (field: string): unknown => {
      const i = index.get(field);
      return i == null ? undefined : cells[i];
    };
    const raw: Record<string, unknown> = {};
    const pending: Omit<ReviewItem, 'id' | 'appId' | 'productName'>[] = [];
    const colOf = (c: ColumnDef) => c.header.trim();

    /** Clean a single-line text cell, recording whitespace fixes. */
    const text = (c: ColumnDef, multiline = false): string | undefined => {
      const v = cell(c.field);
      if (v == null) return undefined;
      if (typeof v !== 'string') return String(v);
      const cleaned = multiline ? cleanMultiline(v) : cleanLine(v);
      if (cleaned === undefined) {
        if (v.length > 0) fixes.add('Blank cell cleared', colOf(c), show(v), '(empty)', rowNumber);
      } else if (cleaned !== v) {
        fixes.add('Extra spaces trimmed', colOf(c), show(v), `"${cleaned}"`, rowNumber);
      }
      return cleaned;
    };

    const col = (field: string) => COLUMNS.find((c) => c.field === field)!;

    const productName = text(col('productName'));
    if (!productName) {
      const hasOther = cells.some((v) => cleanLine(v) !== undefined);
      if (hasOther) skippedRows.push({ row: rowNumber, reason: 'No product name' });
      continue;
    }

    const task: Task = {
      appId: '',
      sourceRow: rowNumber,
      productName,
      countries: [],
      submissionType: '',
      docs: emptyDocs(),
      status: 'Not-Started',
      m: {},
      cycles: [],
      thread: [],
      history: [],
      createdAt: now,
      updatedAt: now,
    };

    for (const c of COLUMNS) {
      if (c.field === 'productName') continue;
      const v = cell(c.field);
      const column = colOf(c);
      switch (c.kind) {
        case 'text': {
          const multiline = c.field === 'notes' || c.field === 'comments' || c.field === 'addsOn';
          const t = text(c, multiline);
          if (t !== undefined) (task as unknown as Record<string, unknown>)[c.field] = t;
          break;
        }
        case 'countries': {
          const t = text(c);
          if (!t) break;
          const parts = splitCountries(t);
          const fixed = parts.map((p) => {
            const n = normalizeCountry(p);
            if (n !== p) fixes.add('Country spelling', column, p, n, rowNumber);
            return n;
          });
          const joined = fixed.join(', ');
          if (parts.length > 1 && parts.join(', ') !== t) fixes.add('Country list spacing', column, `"${t}"`, `"${joined}"`, rowNumber);
          task.countries = [...new Set(fixed)];
          break;
        }
        case 'submissionType': {
          const t = text(c);
          if (!t) break;
          const n = normalizeSubmissionType(t);
          if (n !== t) fixes.add('Submission type', column, t, n, rowNumber);
          task.submissionType = n;
          break;
        }
        case 'division': {
          const t = text(c);
          if (!t) break;
          const n = normalizeDivision(t);
          if (n) {
            if (n !== t) fixes.add('RA division', column, t, n, rowNumber);
            task.raDivision = n;
          } else {
            raw[c.field] = t;
            const sug = DIVISION_SUGGESTIONS[aliasKey(t)];
            pending.push({
              row: rowNumber,
              field: c.field,
              column,
              kind: 'division',
              valueKind: 'division',
              original: t,
              suggestion: sug,
              suggestionLabel: sug,
              message: sug ? `"${t}" is ambiguous.` : `"${t}" is not a known RA division.`,
            });
          }
          break;
        }
        case 'raPerson': {
          const t = text(c);
          if (!t) break;
          const n = normalizeRaPerson(t, derivedRa);
          if (n !== t) fixes.add('RA person alias', column, t, n, rowNumber);
          task.raPerson = n;
          break;
        }
        case 'assignee': {
          const t = text(c);
          if (!t) break;
          const m = MEMBERS.find((x) => x.toLowerCase() === t.toLowerCase());
          if (m) {
            if (m !== t) fixes.add('Labeling person casing', column, t, m, rowNumber);
            task.assignee = m as Member;
          } else {
            raw[c.field] = t;
            pending.push({
              row: rowNumber,
              field: c.field,
              column,
              kind: 'assignee',
              valueKind: 'assignee',
              original: t,
              message: `"${t}" is not a Labeling team member.`,
            });
          }
          break;
        }
        case 'month': {
          if (v == null || cleanLine(v) === undefined) {
            if (typeof v === 'string' && v.length) fixes.add('Blank cell cleared', column, show(v), '(empty)', rowNumber);
            break;
          }
          const n = parseMonth(v);
          if (n) task.month = n;
          else {
            raw[c.field] = v;
            pending.push(unparsed(rowNumber, c, stringify(v), 'month'));
          }
          break;
        }
        case 'date': {
          const p = parseDateCell(typeof v === 'string' ? (cleanLine(v) ?? '') : v, planYear);
          if (typeof v === 'string' && v.length && cleanLine(v) === undefined)
            fixes.add('Blank cell cleared', column, show(v), '(empty)', rowNumber);
          if (p.kind === 'date') {
            (task as unknown as Record<string, unknown>)[c.field] = p.date;
            if (p.fromText) fixes.add('Date typed as text', column, p.fromText, formatDate(p.date), rowNumber);
          } else if (p.kind === 'invalid') {
            raw[c.field] = stringify(v).trim();
            pending.push({
              row: rowNumber,
              field: c.field,
              column,
              kind: 'invalid-date',
              valueKind: 'date',
              original: stringify(v).trim(),
              suggestion: p.suggestion,
              suggestionLabel: p.suggestion ? formatDate(p.suggestion) : undefined,
              message: `${p.reason}.`,
            });
          } else if (p.kind === 'unparsed') {
            raw[c.field] = v;
            pending.push(unparsed(rowNumber, c, stringify(v), 'date'));
          }
          break;
        }
        case 'milestone': {
          const key = STEP_KEYS[c.field];
          const sv = typeof v === 'string' ? (cleanLine(v) ?? '') : v;
          if (typeof v === 'string' && v.length && cleanLine(v) === undefined)
            fixes.add('Blank cell cleared', column, show(v), '(empty)', rowNumber);
          const p = parseDateCell(sv, planYear, true);
          if (p.kind === 'date') {
            task.m[key] = { date: p.date };
            if (p.fromText) fixes.add('Date typed as text', column, p.fromText, formatDate(p.date), rowNumber);
          } else if (p.kind === 'tag') {
            task.m[key] = { tag: p.tag };
            if (p.fromText !== p.tag) fixes.add('Tag casing', column, p.fromText, p.tag, rowNumber);
          } else if (p.kind === 'invalid') {
            raw[c.field] = stringify(v).trim();
            pending.push({
              row: rowNumber,
              field: c.field,
              column,
              kind: 'invalid-date',
              valueKind: 'step',
              original: stringify(v).trim(),
              suggestion: p.suggestion ? ({ date: p.suggestion } as Step) : undefined,
              suggestionLabel: p.suggestion ? formatDate(p.suggestion) : undefined,
              message: `${p.reason}.`,
            });
          } else if (p.kind === 'unparsed') {
            raw[c.field] = v;
            pending.push(unparsed(rowNumber, c, stringify(v), 'step'));
          }
          break;
        }
        case 'doc': {
          const key = c.field.slice(5) as DocKey;
          if (v == null) break;
          if (typeof v === 'number') {
            if (Number.isInteger(v) && v >= 0) task.docs[key] = v;
            else {
              raw[c.field] = v;
              pending.push(unparsed(rowNumber, c, String(v), 'number'));
            }
            break;
          }
          const t = cleanLine(v);
          if (t === undefined) {
            if (String(v).length) fixes.add('Blank cell cleared', column, show(v), '(empty)', rowNumber);
            break;
          }
          if (/^\d+$/.test(t)) {
            task.docs[key] = +t;
            fixes.add('Number stored as text', column, show(v), t, rowNumber);
          } else {
            raw[c.field] = v;
            pending.push(unparsed(rowNumber, c, String(v), 'number'));
          }
          break;
        }
        case 'status': {
          const t = text(c);
          if (!t) {
            fixes.add('Empty status set', column, '(empty)', 'Not-Started', rowNumber);
            break;
          }
          const s = normalizeStatus(t);
          if (s) {
            if (s !== t) fixes.add('Status spelling', column, t, s, rowNumber);
            task.status = s;
          } else {
            raw[c.field] = t;
            pending.push({
              row: rowNumber,
              field: c.field,
              column,
              kind: 'status',
              valueKind: 'status',
              original: t,
              message: `"${t}" is not a known status (kept as Not-Started until you choose).`,
            });
          }
          break;
        }
        case 'yes': {
          const t = text(c);
          if (!t) break;
          const k = t.toLowerCase();
          if (k === 'yes' || k === 'y') {
            if (t !== 'Yes') fixes.add('Yes/No casing', column, t, 'Yes', rowNumber);
            task.archived = 'Yes';
          } else if (k === 'no' || k === 'n') {
            if (t !== 'No') fixes.add('Yes/No casing', column, t, 'No', rowNumber);
            task.archived = 'No';
          } else {
            raw[c.field] = t;
            pending.push(unparsed(rowNumber, c, t, 'text'));
          }
          break;
        }
        case 'yesNoNA': {
          const t = text(c);
          if (!t) break;
          const k = t.toLowerCase();
          const val: YesNoNA | undefined =
            k === 'yes' || k === 'y' ? 'Yes' : k === 'no' || k === 'n' ? 'No' : parseTag(t) === 'NA' ? 'NA' : undefined;
          if (val) {
            if (val !== t) fixes.add('Yes/No casing', column, t, val, rowNumber);
            (task as unknown as Record<string, unknown>)[c.field] = val;
          } else {
            raw[c.field] = t;
            pending.push(unparsed(rowNumber, c, t, 'yesNoNA'));
          }
          break;
        }
      }
    }

    // App-only blocks embedded in Notes / Comments by a previous export
    const rounds = splitBlock(task.comments, ROUNDS_MARKER);
    if (rounds.block !== undefined) {
      task.comments = rounds.text;
      task.cycles = decodeCycles(rounds.block);
    }
    const notes = splitBlock(task.notes, NOTES_MARKER);
    if (notes.block !== undefined) {
      task.notes = notes.text;
      task.thread = decodeThread(notes.block);
    }

    // Individual deliverables: explicit status column first, then the cell fill colour.
    const rowFindings: typeof dlFindings = [];
    {
      const statusText = dlStatusIndex >= 0 ? cleanLine(cells[dlStatusIndex]) : undefined;
      const explicit = statusText ? parseDeliverableStatusText(statusText, MEMBERS) : undefined;
      for (const p of explicit?.problems ?? []) {
        rowFindings.push({ bucket: 'statusColumnProblems', finding: { row: rowNumber, cell: `${colLetter(dlStatusIndex + offset)}${rowNumber}`, appId: '', productName, type: p } });
      }
      const dl: Partial<Record<DocKey, Deliverable>> = {};
      for (const key of DOC_KEYS) {
        const i = index.get(`docs.${key}`);
        if (i == null) continue;
        const ref = `${colLetter(i + offset)}${rowNumber}`;
        const fill = fills?.[i];
        const qty = task.docs[key];
        const base = { row: rowNumber, cell: ref, appId: '', productName, type: DOC_LABELS[key] };
        if (fill || qty > 0) dlReport.cellsRead++;
        if (explicit?.dl[key]) {
          dl[key] = { ...explicit.dl[key]!, cell: ref, ...(fill ? { colorRaw: fill } : {}) };
          dlReport.explicit++;
          dlReport.byStatus[dl[key]!.status] = (dlReport.byStatus[dl[key]!.status] ?? 0) + 1;
          continue;
        }
        const m = classifyFill(fill);
        if (m.status) {
          dl[key] = { status: m.status, cell: ref, colorRaw: m.rgb };
          dlReport.byStatus[m.status] = (dlReport.byStatus[m.status] ?? 0) + 1;
          if (m.kind === 'approximate') rowFindings.push({ bucket: 'approximate', finding: { ...base, color: m.rgb, family: m.family, status: m.status } });
        } else if (m.kind === 'unknown') {
          raw[`fill.docs.${key}`] = m.rgb;
          rowFindings.push({ bucket: 'unknown', finding: { ...base, color: m.rgb, family: m.family } });
          pending.push({
            row: rowNumber,
            field: `dl.${key}`,
            column: `${DOC_LABELS[key]} (${ref})`,
            kind: 'deliverable',
            valueKind: 'deliverableStatus',
            original: `fill #${m.rgb}`,
            message: `Fill colour #${m.rgb} (${m.family}) isn't in the workbook colour legend, so no status was set. The colour is kept and exported unchanged — choose the status it means.`,
          });
        } else if (qty > 0) {
          dlReport.uncoloredCount++;
          if (dlReport.uncolored.length < 300) dlReport.uncolored.push(ref);
        }
      }
      if (Object.keys(dl).length) task.dl = dl;
    }

    // Unknown extra columns are preserved verbatim.
    for (const u of unknown) {
      const v = cells[u.index];
      if (v != null && cleanLine(v) !== undefined) raw[`col:${u.header}`] = v;
    }

    // Stable id (App ID column wins on re-import)
    const existingId = appIdIndex >= 0 ? cleanLine(cells[appIdIndex]) : undefined;
    let appId = existingId ?? makeAppId(rowNumber, productName, task.countries, task.submissionType);
    if (seenIds.has(appId)) appId = appId + '-' + hashString(String(rowNumber)).slice(0, 4);
    seenIds.add(appId);
    task.appId = appId;
    if (Object.keys(raw).length) task.raw = raw;

    // Day/month swap detection
    const dateFields: DateFields = {
      requestDate: task.requestDate,
      completionDate: task.completionDate,
    };
    for (const [path, key] of Object.entries(STEP_KEYS)) {
      const d = task.m[key]?.date;
      if (d) dateFields[path as DateFieldKey] = d;
    }
    for (const f of detectDateSwaps(dateFields, today)) {
      const isStep = f.field.startsWith('m.');
      const c = col(f.field);
      pending.push({
        row: rowNumber,
        field: f.field,
        column: colOf(c),
        kind: 'swap',
        valueKind: isStep ? 'step' : 'date',
        original: formatDate(f.original),
        suggestion: f.suggestion ? (isStep ? ({ date: f.suggestion } as Step) : f.suggestion) : undefined,
        suggestionLabel: f.suggestion ? formatDate(f.suggestion) : undefined,
        message: f.message,
      });
    }

    // Missing deadline on an active task
    if (!task.deadline && raw.deadline === undefined && !isFinished(deriveStage(task).stage)) {
      pending.push({
        row: rowNumber,
        field: 'deadline',
        column: 'Deadline',
        kind: 'missing-deadline',
        valueKind: 'date',
        original: '(empty)',
        message: 'Open task without a deadline — it can never show as overdue or as a planning risk.',
      });
    }
    // Ambiguous CMC state: never invent a receipt date — flag for supervisor review.
    const cmcFlag = raw['m.cmcReceived'] === undefined ? cmcAmbiguity(task) : null;
    if (cmcFlag) {
      pending.push({
        row: rowNumber,
        field: 'm.cmcReceived',
        column: colOf(col('m.cmcReceived')),
        kind: 'cmc',
        valueKind: 'step',
        original: '(empty)',
        message: CMC_AMBIGUITY_MESSAGE[cmcFlag],
      });
    }
    if (!task.assignee && raw.assignee === undefined) {
      pending.push({
        row: rowNumber,
        field: 'assignee',
        column: 'Labeling person',
        kind: 'assignee',
        valueKind: 'assignee',
        original: '(empty)',
        message: 'No labeling person assigned.',
      });
    }

    for (const p of pending) {
      review.push({ ...p, id: `r_${hashString(`${appId}|${p.field}|${p.kind}`)}`, appId, productName });
    }
    for (const f of rowFindings) dlFindings.push({ ...f, finding: { ...f.finding, appId } });
    tasks.push(task);
  }

  const byAssignee: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const t of tasks) {
    const a = t.assignee ?? String(t.raw?.assignee ?? '(none)');
    byAssignee[a] = (byAssignee[a] ?? 0) + 1;
    const s = t.raw?.status ? String(t.raw.status) : t.status;
    byStatus[s] = (byStatus[s] ?? 0) + 1;
  }

  return {
    tasks,
    report: {
      fileName: opts.fileName,
      sheetName: opts.sheetName ?? '',
      importedAt: now,
      rowsRead: grid.rows.length,
      rowsImported: tasks.length,
      skippedRows,
      autoFixes: fixes.list(),
      review,
      unknownColumns: unknown.map((u) => u.header),
      missingColumns: missing,
      byAssignee,
      byStatus,
      deliverables: (() => {
        for (const { finding, bucket } of dlFindings) dlReport[bucket].push(finding);
        return dlReport;
      })(),
    },
  };
}

function unparsed(row: number, c: ColumnDef, original: string, valueKind: ReviewValueKind): Omit<ReviewItem, 'id' | 'appId' | 'productName'> {
  return {
    row,
    field: c.field,
    column: c.header.trim(),
    kind: 'unparsed',
    valueKind,
    original,
    message: `Couldn't read "${original}". The original text is kept and exported unchanged.`,
  };
}
