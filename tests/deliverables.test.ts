import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import XLSXStyle from 'xlsx-js-style';
import { importBuffer, importFixture } from './helpers';
import { buildPlanWorkbook, deliverableFill, sortForExport } from '@/data/export/planSheet';
import { classifyFill, conditionalFormattingRanges, rangeTouchesColumn } from '@/data/import/colors';
import { DELIVERABLE_STATUS_HEADER, PLAN_SHEET_NAME } from '@/data/columns';
import {
  applyDeliverableAction,
  deliverableProgress,
  deliverableStatusText,
  effectiveDeliverable,
  parseDeliverableStatusText,
  taskDeliverables,
} from '@/domain/deliverables';
import { applyChanges } from '@/domain/changes';
import { canEditField } from '@/domain/permissions';
import { MEMBERS, SUPERVISOR, emptyDocs, type Task } from '@/domain/types';

const TODAY = '2026-12-13';
function task(over: Partial<Task> = {}): Task {
  return {
    appId: 't1',
    productName: 'Testol 10 mg Tablets',
    countries: ['Jordan', 'Iraq'],
    submissionType: 'Artwork update',
    docs: { ...emptyDocs(), spc: 2, pil: 1, box: 3 },
    status: 'In-Process',
    m: { cmcReceived: { date: '2026-12-01' } },
    cycles: [],
    thread: [],
    history: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
    assignee: 'Ghaith',
    ...over,
  };
}

describe('deliverable model', () => {
  it('lists deliverables with quantities, ids and implied status', () => {
    const t = task();
    const list = taskDeliverables(t);
    expect(list.map((d) => [d.key, d.quantity, d.status, d.implied])).toEqual([
      ['spc', 2, 'Not started', true],
      ['pil', 1, 'Not started', true],
      ['box', 3, 'Not started', true],
    ]);
    expect(list[0]).toMatchObject({ id: 't1:spc', parentId: 't1', type: 'SPC', assignee: 'Ghaith' });
    // implied from a finished task, with no dates invented
    const done = effectiveDeliverable(task({ status: 'Completed' }), 'pil');
    expect(done.status).toBe('Completed');
    expect(done.completedAt).toBeUndefined();
  });

  it('changes one deliverable without touching the others, with history', () => {
    const t = task();
    const next = applyDeliverableAction(effectiveDeliverable(t, 'spc'), 'start', TODAY, 'Ghaith', '2026-12-13T09:00:00.000Z');
    const res = applyChanges(t, [{ field: 'dl.spc', value: next }], 'Ghaith', '2026-12-13T09:00:00.000Z');
    expect(res.task.dl?.spc).toMatchObject({ status: 'In process', startedAt: TODAY, updatedBy: 'Ghaith' });
    expect(res.task.dl?.box).toBeUndefined();
    expect(res.task.dl?.pil).toBeUndefined();
    expect(res.task.status).toBe('In-Process');
    expect(res.history).toHaveLength(1);
    expect(res.history[0]).toMatchObject({ field: 'dl.spc', from: null });
    // mock-up then complete: only the action's own date is stamped
    const m = applyDeliverableAction(effectiveDeliverable(res.task, 'spc'), 'mockup', '2026-12-14', 'Ghaith', 'x');
    expect(m).toMatchObject({ status: 'Mock-up cycle', startedAt: TODAY, mockupAt: '2026-12-14' });
    expect(m.completedAt).toBeUndefined();
  });

  it('reports progress without completing the task, counting types and documents separately', () => {
    const t = task({ dl: { spc: { status: 'Completed', completedAt: TODAY }, pil: { status: 'In process' }, box: { status: 'Dropped' } } });
    expect(deliverableProgress(t)).toEqual({ total: 2, done: 1, working: 1, quantity: 3, quantityDone: 2 });
    const all = task({ dl: { spc: { status: 'Completed' }, pil: { status: 'Completed' }, box: { status: 'Completed' } } });
    expect(deliverableProgress(all).done).toBe(3);
    expect(all.status).toBe('In-Process'); // never auto-completed
  });

  it('allows the deliverable assignee to update it but not to reassign it', () => {
    const t = task({ dl: { box: { status: 'In process', assignee: 'Majd' } } });
    expect(canEditField('Majd', t, 'dl.box', { status: 'Completed', assignee: 'Majd' })).toBe(true);
    expect(canEditField('Majd', t, 'dl.box', { status: 'Completed', assignee: 'Eyad' })).toBe(false);
    expect(canEditField('Majd', t, 'dl.spc', { status: 'Completed' })).toBe(false);
    expect(canEditField('Majd', t, 'status')).toBe(false);
    expect(canEditField('Ghaith', t, 'dl.box', { status: 'Completed', assignee: 'Eyad' })).toBe(true);
    expect(canEditField(SUPERVISOR, t, 'dl.spc', { status: 'Completed', assignee: 'Dania' })).toBe(true);
    expect(canEditField('Eyad', t, 'dl.box', { status: 'Completed', assignee: 'Majd' })).toBe(false);
  });

  it('writes and reads the explicit status text', () => {
    const t = task({ dl: { spc: { status: 'In process', assignee: 'Majd', startedAt: '2026-12-10' }, box: { status: 'Mock-up cycle', mockupAt: '2026-12-11' } } });
    const text = deliverableStatusText(t);
    expect(text).toBe('SPC: In process · Majd · started 2026-12-10 | Box/label: Mock-up cycle · mock-up 2026-12-11');
    const back = parseDeliverableStatusText(text, MEMBERS);
    expect(back.problems).toEqual([]);
    expect(back.dl).toEqual(t.dl);
    expect(parseDeliverableStatusText('SPC: Weird | Foo: Completed', MEMBERS).problems).toHaveLength(2);
  });
});

describe('cell colours', () => {
  it('maps the workbook colours and flags the rest', () => {
    expect(classifyFill('7030A0')).toMatchObject({ kind: 'exact', status: 'In process' });
    expect(classifyFill('FFFFFF00')).toMatchObject({ kind: 'exact', status: 'Mock-up cycle' });
    expect(classifyFill('92D050').status).toBe('Completed');
    expect(classifyFill('FA43CF').status).toBe('In review');
    expect(classifyFill('FFC000').status).toBe('On hold');
    expect(classifyFill('00B0F0').status).toBe('Already fulfilled');
    expect(classifyFill('B4A7D6')).toMatchObject({ kind: 'approximate', status: 'In process', family: 'purple' });
    expect(classifyFill('C00000')).toMatchObject({ kind: 'unknown', family: 'red' });
    expect(classifyFill('BFBFBF')).toMatchObject({ kind: 'unknown', family: 'grey' });
    expect(classifyFill(undefined).kind).toBe('none');
    expect(classifyFill('FFFFFF').kind).toBe('none');
  });

  it('detects conditional formatting ranges per column', () => {
    const xml = '<worksheet><conditionalFormatting sqref="N2:P400 T5"><cfRule/></conditionalFormatting><conditionalFormatting sqref="$X$2:$X$9"/></worksheet>';
    const ranges = conditionalFormattingRanges(xml);
    expect(ranges).toEqual(['N2:P400 T5', '$X$2:$X$9']);
    expect(rangeTouchesColumn(ranges[0], 'O')).toBe(true);
    expect(rangeTouchesColumn(ranges[0], 'T')).toBe(true);
    expect(rangeTouchesColumn(ranges[0], 'Q')).toBe(false);
    expect(rangeTouchesColumn(ranges[1], 'X')).toBe(true);
  });

  it('imports deliverable statuses from fills, keeps cell refs and reports unknown / uncoloured cells', () => {
    const { tasks, report } = importFixture();
    const tracked = tasks.filter((t) => t.dl && Object.keys(t.dl).length);
    expect(tracked.length).toBeGreaterThan(20);
    const any = tracked[0].dl![Object.keys(tracked[0].dl!)[0] as 'spc']!;
    expect(any.cell).toMatch(/^[N-T]\d+$/);
    const r = report.deliverables!;
    expect(r.byStatus['In process']).toBeGreaterThan(0);
    expect(r.byStatus['Mock-up cycle']).toBeGreaterThan(0);
    expect(r.byStatus['Completed']).toBeGreaterThan(0);
    expect(r.unknown).toHaveLength(1);
    expect(r.unknown[0]).toMatchObject({ color: 'C00000', family: 'red', type: 'SPC' });
    expect(r.approximate.some((f) => f.color === 'B4A7D6' && f.status === 'In process')).toBe(true);
    expect(r.uncoloredCount).toBeGreaterThan(0);
    // unknown colour: no status invented, colour kept, review item raised
    const u = tasks.find((t) => t.appId === r.unknown[0].appId)!;
    expect(u.dl?.spc).toBeUndefined();
    expect(u.raw?.['fill.docs.spc']).toBe('C00000');
    expect(report.review.some((i) => i.kind === 'deliverable' && i.appId === u.appId && i.field === 'dl.spc')).toBe(true);
  });

  it('round-trips statuses, colours and the status column through Excel', () => {
    const { tasks } = importFixture();
    // a manual change after import
    const target = tasks.find((t) => t.docs.box > 0 && !t.dl?.box)!;
    const edited = applyChanges(target, [{ field: 'dl.box', value: { status: 'In review', assignee: 'Dania', reviewSentAt: '2026-12-12' } }], 'Jomana Al Jazara').task;
    const all = tasks.map((t) => (t.appId === target.appId ? edited : t));
    const wb = buildPlanWorkbook(XLSXStyle as unknown as typeof XLSX, sortForExport(all));
    const buf = XLSXStyle.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const read = XLSX.read(buf, { type: 'buffer', cellStyles: true });
    const ws = read.Sheets[PLAN_SHEET_NAME];
    expect(ws['AN1'].v).toBe(DELIVERABLE_STATUS_HEADER);

    const again = importBuffer(buf);
    const back = again.tasks.find((t) => t.appId === target.appId)!;
    expect(back.dl?.box).toMatchObject({ status: 'In review', assignee: 'Dania', reviewSentAt: '2026-12-12' });
    expect(deliverableFill(back, 'box')).toBe('FA43CF');
    // every other tracked deliverable keeps its status; unknown colours are written back unchanged
    for (const t of tasks) {
      const b = again.tasks.find((x) => x.appId === t.appId)!;
      for (const [k, d] of Object.entries(t.dl ?? {})) if (t.appId !== target.appId || k !== 'box') expect(b.dl?.[k as 'spc']?.status).toBe(d!.status);
      if (t.raw?.['fill.docs.spc']) expect(b.raw?.['fill.docs.spc']).toBe(t.raw['fill.docs.spc']);
    }
    // neighbouring cells untouched: quantities identical
    for (const t of tasks) expect(again.tasks.find((x) => x.appId === t.appId)!.docs).toEqual(t.docs);
  });
});
