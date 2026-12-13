import { describe, expect, it } from 'vitest';
import { detectDateSwaps, swapDayMonth } from '@/data/import/dateSwap';
import { addDays, diffDays, diffWorkingDays, excelSerialToISO, isoToExcelSerial, todayISO } from '@/domain/dates';
import { applyChanges } from '@/domain/changes';
import { bottlenecks, memberWorkload, turnaround, workloadHint } from '@/domain/metrics';
import { daysUntilDeadline, daysWaiting, isDueSoon, isOverdue, isStale, totalDeliverables } from '@/domain/overdue';
import { canEditField, canEditTask, canManageTasks, viewOnlyReason } from '@/domain/permissions';
import { deriveStage, milestoneProgress, nextAction, stepsToClear, stepsToReach } from '@/domain/stage';
import { emptyDocs, type Milestones, type Status, type Task } from '@/domain/types';

const TODAY = '2026-12-13';

function task(over: Partial<Task> = {}): Task {
  return {
    appId: 't1',
    productName: 'Testol 10 mg Tablets',
    countries: ['Jordan'],
    submissionType: 'Artwork update',
    docs: emptyDocs(),
    status: 'In-Process',
    m: {},
    cycles: [],
    thread: [],
    history: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
    assignee: 'Ghaith',
    ...over,
  };
}
const st = (m: Milestones, status: Status = 'In-Process') => deriveStage({ m, status });

describe('dates', () => {
  it('uses the local date for today', () => {
    expect(todayISO(new Date(2026, 11, 13, 23, 59))).toBe('2026-12-13');
    expect(todayISO(new Date(2026, 0, 1, 0, 1))).toBe('2026-01-01');
  });
  it('round-trips Excel serials', () => {
    expect(excelSerialToISO(46216)).toBe('2026-07-13');
    expect(isoToExcelSerial('2026-07-13')).toBe(46216);
  });
  it('counts working days Sun–Thu', () => {
    // 2026-12-10 is a Thursday; next Sunday is 2026-12-13
    expect(diffDays('2026-12-10', '2026-12-13')).toBe(3);
    expect(diffWorkingDays('2026-12-10', '2026-12-13')).toBe(1);
    expect(diffWorkingDays('2026-12-13', '2026-12-20')).toBe(5);
    expect(diffWorkingDays('2026-12-01', '2026-12-31')).toBe(22 - 0);
    expect(diffWorkingDays('2026-12-20', '2026-12-13')).toBe(-5);
  });
});

describe('stage derivation', () => {
  it('follows the lifecycle', () => {
    expect(st({})).toEqual({ stage: 'Awaiting CMC', pendingWith: 'RA' });
    expect(st({ cmcReceived: { date: '2026-11-01' } })).toEqual({ stage: 'Ready to prepare', pendingWith: 'Labeling' });
    expect(st({ cmcReceived: { tag: 'DL' } }).stage).toBe('Ready to prepare');
    expect(st({ cmcReceived: { date: '2026-11-01' }, designRequested: { date: '2026-11-02' } }).pendingWith).toBe('Design');
    expect(st({ designRequested: { tag: 'Unified' }, mockupReceived: { tag: 'Unified' } }).stage).toBe('Ready for review');
  });

  it('runs SR and PV in parallel; PV can be NA', () => {
    const base: Milestones = { cmcReceived: { date: 'x' }, designRequested: { date: 'x' }, mockupReceived: { date: '2026-11-05' } };
    expect(st({ ...base, srSent: { date: '2026-11-06' } }).stage).toBe('Awaiting SR');
    expect(st({ ...base, srSent: { date: '2026-11-06' }, pvSent: { date: '2026-11-06' } })).toEqual({
      stage: 'Awaiting SR & PV',
      pendingWith: 'SR & PV',
    });
    expect(st({ ...base, srSent: { date: 'a' }, srReceived: { date: 'b' }, pvSent: { date: 'a' } }).stage).toBe('Awaiting PV');
    expect(st({ ...base, srSent: { date: 'a' }, srReceived: { date: 'b' } }).stage).toBe('Ready for review');
    expect(st({ ...base, srSent: { date: 'a' }, srReceived: { date: 'b' }, pvSent: { tag: 'NA' } }).stage).toBe('Review done');
    expect(st({ ...base, srSent: { date: 'a' }, pvSent: { tag: 'NA' }, pvReceived: { tag: 'NA' } }).stage).toBe('Awaiting SR');
    expect(st({ ...base, srSent: { date: 'a' }, srReceived: { date: 'b' }, pvSent: { date: 'a' }, pvReceived: { date: 'c' } })).toEqual({
      stage: 'Review done',
      pendingWith: 'Labeling',
    });
    expect(st({ ...base, uploadRequested: { date: 'a' } })).toEqual({ stage: 'Awaiting upload', pendingWith: 'Design' });
    expect(st({ ...base, uploaded: { date: 'a' } }).stage).toBe('Completed');
  });

  it('lets status override milestones', () => {
    expect(st({ uploaded: { date: 'a' } }, 'Dropped').stage).toBe('Dropped');
    expect(st({}, 'Completed - Dropped').stage).toBe('Dropped');
    expect(st({}, 'On-hold').stage).toBe('On hold');
    expect(st({}, 'Completed - On hold').stage).toBe('On hold');
    expect(st({}, 'Already Fulfilled').stage).toBe('Already fulfilled');
    expect(st({}, 'Completed').stage).toBe('Completed');
    expect(st({ cmcReceived: { date: 'a' } }, 'Mock-up cycle').stage).toBe('Ready to prepare');
  });

  it('suggests the next action and board moves', () => {
    expect(nextAction({ m: { cmcReceived: { date: 'a' } }, status: 'In-Process' })).toEqual({
      steps: ['designRequested'],
      label: 'Mockup request sent — today',
    });
    expect(nextAction({ m: { mockupReceived: { date: 'a' } }, status: 'In-Process' })?.steps).toEqual(['srSent', 'pvSent']);
    expect(nextAction({ m: { mockupReceived: { date: 'a' }, pvSent: { tag: 'NA' } }, status: 'In-Process' })?.steps).toEqual(['srSent']);
    expect(nextAction({ m: {}, status: 'Completed' })).toBeNull();
    expect(stepsToReach({ m: { cmcReceived: { date: 'a' } } }, 'Ready for review')).toEqual(['designRequested', 'mockupReceived']);
    expect(stepsToReach({ m: { mockupReceived: { date: 'a' }, pvSent: { tag: 'NA' } } }, 'Review done')).toEqual([
      'cmcReceived',
      'designRequested',
      'srSent',
      'srReceived',
    ]);
    expect(stepsToClear({ m: { cmcReceived: { date: 'a' }, designRequested: { date: 'b' }, mockupReceived: { date: 'c' } } }, 'Ready to prepare')).toEqual([
      'designRequested',
      'mockupReceived',
    ]);
    expect(milestoneProgress({ cmcReceived: { date: 'a' }, pvSent: { tag: 'NA' }, pvReceived: { tag: 'NA' } })).toEqual({ done: 3, total: 9 });
  });
});

describe('overdue and waiting', () => {
  // Active = CMC received. Awaiting-CMC tasks never count as labeling overdue.
  const act = (over: Partial<Task> = {}) => task({ ...over, m: { cmcReceived: { date: '2026-11-01' }, ...over.m } });
  it('is overdue only after the deadline and while active', () => {
    expect(isOverdue(act({ deadline: '2026-12-12' }), TODAY)).toBe(true);
    expect(isOverdue(act({ deadline: '2026-12-13' }), TODAY)).toBe(false);
    expect(isOverdue(act({ deadline: '2026-12-01', status: 'Completed' }), TODAY)).toBe(false);
    expect(isOverdue(act({ deadline: '2026-12-01', status: 'On-hold' }), TODAY)).toBe(false);
    expect(isOverdue(act({ deadline: '2026-12-01', m: { uploaded: { date: '2026-11-30' } } }), TODAY)).toBe(false);
    expect(isOverdue(act({}), TODAY)).toBe(false);
    // Awaiting CMC: not overdue, even past the deadline
    expect(isOverdue(task({ deadline: '2026-12-01' }), TODAY)).toBe(false);
  });
  it('computes due soon and days until deadline', () => {
    expect(isDueSoon(act({ deadline: '2026-12-20' }), TODAY)).toBe(true);
    expect(isDueSoon(act({ deadline: '2026-12-21' }), TODAY)).toBe(false);
    expect(isDueSoon(task({ deadline: '2026-12-20' }), TODAY)).toBe(false);
    expect(daysUntilDeadline(task({ deadline: '2026-12-10' }), TODAY)).toBe(-3);
  });
  it('counts days waiting on Design / SR / PV only', () => {
    const t = task({ m: { cmcReceived: { date: '2026-12-01' }, designRequested: { date: '2026-12-03' } } });
    expect(daysWaiting(t, TODAY)).toBe(10);
    expect(daysWaiting(t, TODAY, true)).toBe(diffWorkingDays('2026-12-03', TODAY));
    expect(daysWaiting(task({ m: { cmcReceived: { date: '2026-12-01' } } }), TODAY)).toBeNull();
  });
  it('flags stale tasks', () => {
    expect(isStale(task({ m: { cmcReceived: { date: '2026-11-01' } } }), TODAY)).toBe(true);
    expect(isStale(task({ m: { cmcReceived: { date: '2026-12-05' } } }), TODAY)).toBe(false);
    expect(isStale(task({ m: { cmcReceived: { date: '2026-11-01' } } }), TODAY, 60)).toBe(false);
  });
  it('totals deliverables', () => {
    expect(totalDeliverables(task({ docs: { spc: 2, pil: 1, apil: 1, designedPil: 1, box: 2, jl: 0, tf: 0 } }))).toBe(7);
  });
});

describe('metrics', () => {
  const t = task({
    requestDate: '2026-07-01',
    completionDate: '2026-08-10',
    m: {
      cmcReceived: { date: '2026-07-05' },
      designRequested: { date: '2026-07-06' },
      mockupReceived: { date: '2026-07-12' },
      srSent: { date: '2026-07-13' },
      srReceived: { date: '2026-07-20' },
      pvSent: { tag: 'NA' },
      uploadRequested: { date: '2026-07-21' },
      uploaded: { date: '2026-07-23' },
    },
  });
  it('computes turnarounds in calendar and working days', () => {
    expect(turnaround(t, 'design')).toBe(6);
    expect(turnaround(t, 'sr')).toBe(7);
    expect(turnaround(t, 'pv')).toBeNull();
    expect(turnaround(t, 'upload')).toBe(2);
    expect(turnaround(t, 'total')).toBe(18);
    expect(turnaround(t, 'sr', true)).toBe(5);
    expect(turnaround(task({ requestDate: '2026-07-01', completionDate: '2026-07-11' }), 'total')).toBe(10);
  });
  it('builds workload, bottlenecks and hints', () => {
    const tasks = [
      task({ appId: 'a', assignee: 'Ghaith', deadline: '2026-12-01', m: { cmcReceived: { date: '2026-11-20' } }, docs: { ...emptyDocs(), pil: 4 } }),
      // Awaiting CMC: visible as planned, but not workload or overdue
      task({ appId: 'e', assignee: 'Ghaith', deadline: '2026-12-01', docs: { ...emptyDocs(), box: 50 } }),
      task({ appId: 'b', assignee: 'Majd', status: 'Completed' }),
      task({ appId: 'c', assignee: 'Majd', m: { designRequested: { date: '2026-12-03' } }, docs: { ...emptyDocs(), box: 10 } }),
      task({ appId: 'd', assignee: 'Eyad', m: { mockupReceived: { date: 'x' }, srSent: { date: '2026-12-08' }, pvSent: { date: '2026-12-09' } }, docs: { ...emptyDocs(), spc: 4 } }),
    ];
    const load = memberWorkload(tasks, TODAY);
    expect(load.find((l) => l.member === 'Ghaith')).toMatchObject({ active: 1, overdue: 1, activeDeliverables: 4, planned: 1 });
    expect(load.find((l) => l.member === 'Majd')).toMatchObject({ active: 1, completed: 1 });
    const b = bottlenecks(tasks, TODAY);
    expect(b.find((x) => x.party === 'Design')).toMatchObject({ count: 1, avgDays: 10 });
    expect(b.find((x) => x.party === 'SR')?.count).toBe(1);
    expect(b.find((x) => x.party === 'PV')?.count).toBe(1);
    expect(b.find((x) => x.party === 'RA')?.count).toBe(1);
    expect(workloadHint(load)).toMatch(/fewer active deliverables/);
  });
});

describe('permissions', () => {
  it('lets members edit only their own tasks', () => {
    const majds = task({ assignee: 'Majd' });
    expect(canEditTask('Ghaith', majds)).toBe(false);
    expect(viewOnlyReason('Ghaith', majds)).toBe('View only — assigned to Majd');
    expect(canEditTask('Majd', majds)).toBe(true);
    expect(canEditTask('Jomana Al Jazara', majds)).toBe(true);
    expect(canEditField('Majd', majds, 'assignee')).toBe(false);
    expect(canEditField('Jomana Al Jazara', majds, 'assignee')).toBe(true);
    expect(canManageTasks('Majd')).toBe(false);
    expect(canManageTasks('Jomana Al Jazara')).toBe(true);
  });
});

describe('change application', () => {
  it('records who/when/field/old/new and skips no-ops', () => {
    const t = task();
    const { task: next, history } = applyChanges(t, [
      { field: 'status', value: 'Completed' },
      { field: 'm.uploaded', value: { date: TODAY } },
      { field: 'docs.pil', value: 0 },
    ], 'Ghaith', '2026-12-13T09:00:00.000Z');
    expect(history).toHaveLength(2);
    expect(history[0]).toEqual({ by: 'Ghaith', at: '2026-12-13T09:00:00.000Z', field: 'status', from: 'In-Process', to: 'Completed' });
    expect(next.m.uploaded).toEqual({ date: TODAY });
    expect(next.history).toHaveLength(2);
    expect(next.updatedBy).toBe('Ghaith');
    const cleared = applyChanges(next, [{ field: 'm.uploaded', value: undefined }], 'Ghaith').task;
    expect(cleared.m.uploaded).toBeUndefined();
    expect('uploaded' in cleared.m).toBe(false);
  });
});

describe('day/month swap detector', () => {
  it('only swaps when the day is 12 or less', () => {
    expect(swapDayMonth('2026-12-07')).toBe('2026-07-12');
    expect(swapDayMonth('2026-10-25')).toBeUndefined();
    expect(swapDayMonth('2026-05-05')).toBeUndefined();
  });
  it('flags out-of-range dates', () => {
    const f = detectDateSwaps({ requestDate: '2026-11-03', 'm.cmcReceived': '2026-05-11' }, TODAY);
    expect(f).toEqual([expect.objectContaining({ field: 'm.cmcReceived', suggestion: '2026-11-05', rule: 'range' })]);
    const future = detectDateSwaps({ 'm.srReceived': '2026-12-28' }, TODAY);
    expect(future[0]).toMatchObject({ rule: 'range' });
    expect(future[0].suggestion).toBeUndefined();
  });
  it('flags out-of-order dates and respects parallel lanes', () => {
    const f = detectDateSwaps(
      { 'm.cmcReceived': '2026-07-05', 'm.designRequested': '2026-12-07', 'm.mockupReceived': '2026-07-20', 'm.uploaded': '2026-08-05' },
      TODAY,
    );
    expect(f).toEqual([expect.objectContaining({ field: 'm.designRequested', suggestion: '2026-07-12', rule: 'order' })]);
    // PV sent later than SR received is fine (different lanes)
    expect(detectDateSwaps({ 'm.srSent': '2026-10-01', 'm.srReceived': '2026-10-03', 'm.pvSent': '2026-11-01' }, TODAY)).toEqual([]);
  });
  it('leaves normal, ordered dates alone', () => {
    let d = '2026-09-01';
    const fields: Record<string, string> = { requestDate: d };
    for (const k of ['m.cmcReceived', 'm.designRequested', 'm.mockupReceived', 'm.srSent', 'm.srReceived', 'm.uploadRequested', 'm.uploaded', 'completionDate']) {
      d = addDays(d, 4);
      fields[k] = d;
    }
    expect(detectDateSwaps(fields, TODAY)).toEqual([]);
  });
});
