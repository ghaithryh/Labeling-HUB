import { describe, expect, it } from 'vitest';
import { reviewDoneChanges, reviewItem, reviewQueue, reviewsDone, srPending } from '@/domain/review';
import { applyChanges } from '@/domain/changes';
import { SUPERVISOR, emptyDocs, type Task } from '@/domain/types';

const TODAY = '2026-12-15'; // Tuesday

function task(over: Partial<Task> = {}): Task {
  return {
    appId: 't1',
    productName: 'Testol 10 mg Tablets',
    countries: ['Jordan'],
    submissionType: 'Artwork update',
    docs: { ...emptyDocs(), spc: 1, box: 2 },
    status: 'In-Process',
    m: { cmcReceived: { date: '2026-12-01' }, designRequested: { date: '2026-12-02' }, mockupReceived: { date: '2026-12-06' } },
    cycles: [],
    thread: [],
    history: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
    assignee: 'Ghaith',
    ...over,
  };
}

describe('second review (supervisor) queue', () => {
  it('a task sent to SR and not answered is waiting for review', () => {
    const t = task({ m: { ...task().m, srSent: { date: '2026-12-10' } } });
    expect(srPending(t)).toBe(true);
    const it = reviewItem(t, TODAY)!;
    expect(it.taskLevel).toBe(true);
    expect(it.sentOn).toBe('2026-12-10');
    expect(it.days).toBeGreaterThan(0);
  });
  it('SR answered, SR tagged NA, or task finished: not in the queue', () => {
    expect(reviewItem(task({ m: { ...task().m, srSent: { date: '2026-12-10' }, srReceived: { date: '2026-12-12' } } }), TODAY)).toBeNull();
    expect(reviewItem(task({ m: { ...task().m, srSent: { tag: 'NA' } } }), TODAY)).toBeNull();
    expect(reviewItem(task({ status: 'Completed', m: { ...task().m, srSent: { date: '2026-12-10' } } }), TODAY)).toBeNull();
    expect(reviewItem(task(), TODAY)).toBeNull();
  });
  it('a single deliverable sent for review puts the task in the queue', () => {
    const t = task({ dl: { box: { status: 'In review', reviewSentAt: '2026-12-13' }, spc: { status: 'In process' } } });
    const it = reviewItem(t, TODAY)!;
    expect(it.taskLevel).toBe(false);
    expect(it.deliverables.map((d) => d.key)).toEqual(['box']);
    expect(it.sentOn).toBe('2026-12-13');
  });
  it('queue is oldest first', () => {
    const a = task({ appId: 'a', m: { ...task().m, srSent: { date: '2026-12-14' } } });
    const b = task({ appId: 'b', m: { ...task().m, srSent: { date: '2026-12-07' } } });
    expect(reviewQueue([a, b], TODAY).map((x) => x.task.appId)).toEqual(['b', 'a']);
  });
  it('"Review done" records the SR date and returns only the reviewed deliverables', () => {
    const t = task({ m: { ...task().m, srSent: { date: '2026-12-10' } }, dl: { box: { status: 'In review', reviewSentAt: '2026-12-10' }, spc: { status: 'Mock-up cycle' } } });
    const changes = reviewDoneChanges(reviewItem(t, TODAY)!, TODAY, SUPERVISOR, '2026-12-15T09:00:00.000Z');
    expect(changes.map((c) => c.field).sort()).toEqual(['dl.box', 'm.srReceived']);
    const after = applyChanges(t, changes, SUPERVISOR, '2026-12-15T09:00:00.000Z').task;
    expect(after.m.srReceived?.date).toBe(TODAY);
    expect(after.dl?.box?.status).toBe('In process');
    expect(after.dl?.box?.reviewBackAt).toBe(TODAY);
    expect(after.dl?.spc?.status).toBe('Mock-up cycle');
    expect(reviewItem(after, TODAY)).toBeNull();
    expect(reviewsDone([after], '2026-12-13', TODAY)).toBe(1);
  });
});
