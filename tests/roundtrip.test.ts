import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';
import { importBuffer, importFixture } from './helpers';
import { buildPlanWorkbook, sortForExport, statusFill, EXCEL_COLORS } from '@/data/export/planSheet';
import { APP_ID_HEADER, COLUMNS, PLAN_SHEET_NAME } from '@/data/columns';
import { applyChanges } from '@/domain/changes';
import type { Task } from '@/domain/types';
import { applyMerge, buildUpdatesFile, parseUpdatesFile, previewMerge } from '@/data/merge/updates';

function comparable(t: Task) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sourceRow, createdAt, updatedAt, history, updatedBy, ...rest } = t;
  // Cell references are provenance of the file read (rows shift when stray rows are dropped).
  if (rest.dl) rest.dl = Object.fromEntries(Object.entries(rest.dl).map(([k, d]) => [k, { ...d!, cell: undefined }]));
  return rest;
}

function exportAndReimport(tasks: Task[]) {
  const wb = buildPlanWorkbook(XLSXStyle as unknown as typeof XLSX, sortForExport(tasks));
  const buf = XLSXStyle.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return { buf, result: importBuffer(buf) };
}

describe('import → export → re-import', () => {
  it('keeps the sheet layout: name, headers A–AL in order, App ID in AM', () => {
    const { tasks } = importFixture();
    const { buf } = exportAndReimport(tasks);
    const wb = XLSX.read(buf, { type: 'buffer', cellStyles: true });
    expect(wb.SheetNames).toEqual([PLAN_SHEET_NAME]);
    const ws = wb.Sheets[PLAN_SHEET_NAME];
    const headers = COLUMNS.map((_, i) => ws[XLSX.utils.encode_cell({ r: 0, c: i })]?.v);
    expect(headers).toEqual(COLUMNS.map((c) => c.header));
    expect(ws['AM1'].v).toBe(APP_ID_HEADER);
    expect(ws['B1'].v).toBe('Product name ');
    // Dates are real Excel dates (numbers) formatted dd/mm/yyyy
    const deadlineCell = Object.keys(ws).find((k) => /^K\d+$/.test(k) && k !== 'K1' && ws[k].t === 'n');
    expect(deadlineCell).toBeTruthy();
    expect(ws[deadlineCell!].z ?? ws[deadlineCell!].w).toMatch(/dd\/mm\/yyyy|\d{2}\/\d{2}\/\d{4}/);
  });

  it('re-import produces identical tasks', () => {
    const { tasks } = importFixture();
    const { result } = exportAndReimport(tasks);
    expect(result.tasks).toHaveLength(tasks.length);
    const byId = new Map(result.tasks.map((t) => [t.appId, t]));
    for (const t of tasks) {
      const again = byId.get(t.appId);
      expect(again, t.appId).toBeTruthy();
      expect(comparable(again!)).toEqual(comparable(t));
    }
  });

  it('round-trips app-only data: notes thread, review rounds, edits', () => {
    const { tasks } = importFixture();
    const t0 = tasks.find((t) => t.assignee === 'Ghaith' && t.m.mockupReceived?.date)!;
    let edited = applyChanges(t0, [
      { field: 'thread', value: { id: 'n_x', by: 'Ghaith', at: new Date(2026, 11, 13, 10, 42).toISOString(), text: 'Called Design\nthey promised Sunday' } },
      { field: 'cycles', value: [{ round: 1, archivedAt: '2026-11-02', by: 'Ghaith', m: { mockupReceived: { date: '2026-10-30' }, srSent: { tag: 'NA' }, pvSent: { tag: 'On hold' } } }] },
      { field: 'm.srSent', value: { date: '2026-12-01' } },
      { field: 'docs.tf', value: 3 },
    ], 'Ghaith').task;
    edited = { ...edited, thread: edited.thread.map((n) => ({ ...n, id: n.id })) };
    const modified = tasks.map((t) => (t.appId === t0.appId ? edited : t));
    const { result } = exportAndReimport(modified);
    const again = result.tasks.find((t) => t.appId === t0.appId)!;
    expect(again.cycles).toEqual(edited.cycles);
    expect(again.thread.map(({ by, at, text }) => ({ by, at, text }))).toEqual(edited.thread.map(({ by, at, text }) => ({ by, at, text })));
    expect(again.notes).toEqual(edited.notes);
    expect(again.comments).toEqual(edited.comments);
    expect(again.m.srSent).toEqual({ date: '2026-12-01' });
    expect(again.docs.tf).toBe(3);
  });

  it('colours status cells with the team colour code', () => {
    expect(statusFill({ status: 'Completed', m: {} })).toBe(EXCEL_COLORS.completed);
    expect(statusFill({ status: 'Dropped', m: {} })).toBe(EXCEL_COLORS.droppedOrHold);
    expect(statusFill({ status: 'Already Fulfilled', m: {} })).toBe(EXCEL_COLORS.alreadyFulfilled);
    expect(statusFill({ status: 'In-Process', m: { srSent: { date: 'x' } } })).toBe(EXCEL_COLORS.pendingFeedback);
    expect(statusFill({ status: 'In-Process', m: { uploadRequested: { date: 'x' } } })).toBe(EXCEL_COLORS.mockupUpload);
    expect(statusFill({ status: 'Not-Started', m: {} })).toBeUndefined();
  });
});

describe('export my updates → merge team updates', () => {
  const base = importFixture().tasks;
  const master: Record<string, Task> = Object.fromEntries(base.map((t) => [t.appId, t]));
  const ghaithTask = base.find((t) => t.assignee === 'Ghaith' && t.status === 'In-Process')!;
  const ghaithTask2 = base.filter((t) => t.assignee === 'Ghaith' && t.status === 'Not-Started')[0];
  const majdTask = base.find((t) => t.assignee === 'Majd')!;

  // Ghaith's device: edits his own tasks
  const ghaithDevice = { ...master };
  const at = (min: number) => new Date(Date.UTC(2026, 11, 13, 8, min)).toISOString();
  ghaithDevice[ghaithTask.appId] = applyChanges(ghaithTask, [{ field: 'm.srSent', value: { date: '2026-12-13' } }], 'Ghaith', at(1)).task;
  ghaithDevice[ghaithTask.appId] = applyChanges(ghaithDevice[ghaithTask.appId], [{ field: 'docs.pil', value: 5 }], 'Ghaith', at(2)).task;
  ghaithDevice[ghaithTask2.appId] = applyChanges(ghaithTask2, [{ field: 'status', value: 'In-Process' }, { field: 'thread', value: { id: 'n1', by: 'Ghaith', at: at(3), text: 'Started' } }], 'Ghaith', at(3)).task;
  // A sneaky edit on Majd's task (should be blocked by permissions)
  const forged = applyChanges(majdTask, [{ field: 'notes', value: 'forged' }], 'Ghaith', at(4)).task;
  ghaithDevice[majdTask.appId] = forged;

  it('exports only my changes since the last sync', () => {
    const file = buildUpdatesFile(Object.values(ghaithDevice), 'Ghaith', null, at(10));
    expect(file.changes.map((c) => c.field).sort()).toEqual(['docs.pil', 'm.srSent', 'notes', 'status', 'thread']);
    const later = buildUpdatesFile(Object.values(ghaithDevice), 'Ghaith', at(2), at(10));
    expect(later.changes.map((c) => c.field).sort()).toEqual(['notes', 'status', 'thread']);
    expect(parseUpdatesFile(JSON.stringify(file)).user).toBe('Ghaith');
    expect(() => parseUpdatesFile('{"a":1}')).toThrow();
  });

  it('previews the diff, flags conflicts and applies with newest-wins', () => {
    const file = buildUpdatesFile(Object.values(ghaithDevice), 'Ghaith', null, at(10));
    // Supervisor changed docs.pil on the master AFTER Ghaith did → master wins that conflict
    const sup = { ...master };
    sup[ghaithTask.appId] = applyChanges(ghaithTask, [{ field: 'docs.pil', value: 9 }], 'Jomana Al Jazara', at(5)).task;
    const preview = previewMerge(sup, [file]);
    const byField = (f: string) => preview.items.find((i) => i.change.field === f)!;
    expect(byField('m.srSent').status).toBe('apply');
    expect(byField('docs.pil')).toMatchObject({ status: 'conflict', winner: 'current', apply: false });
    expect(byField('notes').status).toBe('not-permitted');
    expect(byField('thread').status).toBe('apply');
    expect(preview.perFile[0]).toMatchObject({ user: 'Ghaith', conflicts: 1 });

    const { tasks: merged, applied } = applyMerge(sup, preview.items);
    expect(applied).toBe(3);
    expect(merged[ghaithTask.appId].m.srSent).toEqual({ date: '2026-12-13' });
    expect(merged[ghaithTask.appId].docs.pil).toBe(9);
    expect(merged[ghaithTask2.appId].status).toBe('In-Process');
    expect(merged[ghaithTask2.appId].thread).toHaveLength(1);
    expect(merged[majdTask.appId].notes).toBe(majdTask.notes);
    // History keeps the original author
    expect(merged[ghaithTask.appId].history.at(-1)).toMatchObject({ by: 'Ghaith', field: 'm.srSent' });

    // Merging the same file again changes nothing
    const again = previewMerge(merged, [file]);
    expect(again.items.filter((i) => i.apply)).toHaveLength(0);
  });

  it('lets an incoming change win when it is newer', () => {
    const file = buildUpdatesFile(Object.values(ghaithDevice), 'Ghaith', null, at(10));
    const sup = { ...master };
    sup[ghaithTask.appId] = applyChanges(ghaithTask, [{ field: 'docs.pil', value: 9 }], 'Jomana Al Jazara', at(0)).task;
    const item = previewMerge(sup, [file]).items.find((i) => i.change.field === 'docs.pil')!;
    expect(item).toMatchObject({ status: 'conflict', winner: 'incoming', apply: true });
  });
});
