import { describe, expect, it } from 'vitest';
import { activationDate, cmcAmbiguity, isLabelingOverdue, lifecycleOf, planningRisk } from '@/domain/lifecycle';
import { computeDerived } from '@/store/derived';
import { stepChanges } from '@/store';
import { applyChanges } from '@/domain/changes';
import { cleanGrid } from '@/data/import/clean';
import { COLUMNS } from '@/data/columns';
import { emptyDocs, type Task } from '@/domain/types';

const TODAY = '2026-12-13';
const OPTS = { workingDays: false, staleDays: 14, dueSoonDays: 7 };

function task(over: Partial<Task> = {}): Task {
  return {
    appId: 't1',
    productName: 'Testol 10 mg Tablets',
    countries: ['Jordan'],
    submissionType: 'Artwork update',
    docs: { ...emptyDocs(), spc: 1, pil: 2 },
    status: 'Not-Started',
    m: {},
    cycles: [],
    thread: [],
    history: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
    assignee: 'Ghaith',
    ...over,
  };
}

describe('CMC lifecycle', () => {
  it('treats awaiting CMC as planned, not active', () => {
    const t = task({ deadline: '2026-12-01' });
    expect(lifecycleOf(t)).toBe('planned');
    const d = computeDerived(t, TODAY, OPTS);
    expect(d).toMatchObject({ planned: true, active: false, finished: false, overdue: false, dueSoon: false });
    // planning risk stays visible
    expect(d.planningRisk).toBe('deadline-passed');
    expect(planningRisk(task({ deadline: '2026-12-20' }), TODAY)).toBe('deadline-near');
    expect(planningRisk(task({ deadline: '2027-03-01' }), TODAY)).toBeNull();
  });

  it('activates on CMC received, records history and starts the clock', () => {
    const t = task({ deadline: '2026-12-01' });
    const changes = stepChanges(t, ['cmcReceived'], { date: '2026-12-10' }, TODAY);
    const res = applyChanges(t, changes, 'Ghaith', '2026-12-10T08:00:00.000Z');
    expect(res.task.status).toBe('In-Process');
    expect(res.history.map((h) => h.field)).toEqual(expect.arrayContaining(['m.cmcReceived', 'status']));
    expect(lifecycleOf(res.task)).toBe('active');
    expect(activationDate(res.task)).toEqual({ date: '2026-12-10', source: 'cmc' });
    const d = computeDerived(res.task, TODAY, OPTS);
    expect(d).toMatchObject({ active: true, planned: false, overdue: true, planningRisk: null, activatedOn: '2026-12-10' });
  });

  it('never reactivates finished tasks', () => {
    for (const status of ['Completed', 'Dropped', 'On-hold', 'Already Fulfilled', 'Completed - Dropped'] as const) {
      const t = task({ status, deadline: '2026-12-01' });
      const changes = stepChanges(t, ['cmcReceived'], { date: '2026-12-10' }, TODAY);
      expect(changes.find((c) => c.field === 'status')).toBeUndefined();
      const after = applyChanges(t, changes, 'Ghaith', '2026-12-10T08:00:00.000Z').task;
      expect(lifecycleOf(after)).toBe('finished');
      expect(isLabelingOverdue(after, TODAY)).toBe(false);
    }
  });

  it('flags ambiguous CMC records instead of inventing dates', () => {
    const later = task({ status: 'In-Process', m: { designRequested: { date: '2026-12-02' } } });
    expect(cmcAmbiguity(later)).toBe('later-steps-without-cmc');
    expect(activationDate(later)).toEqual({ date: '2026-12-02', source: 'inferred' });
    expect(later.m.cmcReceived).toBeUndefined();
    expect(cmcAmbiguity(task({ status: 'In-Process' }))).toBe('in-process-without-cmc');
    expect(lifecycleOf(task({ status: 'In-Process' }))).toBe('planned');
    expect(cmcAmbiguity(task())).toBeNull();
    expect(cmcAmbiguity(task({ status: 'Completed' }))).toBeNull();
    expect(cmcAmbiguity(task({ m: { cmcReceived: { date: '2026-12-01' } } }))).toBeNull();
  });

  it('raises a supervisor review item on import for ambiguous CMC rows', () => {
    const headers = COLUMNS.map((c) => c.header);
    const idx = (f: string) => COLUMNS.findIndex((c) => c.field === f);
    const row = (over: Record<string, unknown>) => {
      const cells: unknown[] = new Array(headers.length).fill(null);
      for (const [f, v] of Object.entries(over)) cells[idx(f)] = v;
      return cells;
    };
    const res = cleanGrid(
      {
        headers,
        rows: [
          { rowNumber: 2, cells: row({ productName: 'Alpha 5 mg', status: 'In-Process', assignee: 'Majd', deadline: '2027-01-10', 'm.designRequested': '2026-12-02' }) },
          { rowNumber: 3, cells: row({ productName: 'Beta 5 mg', status: 'In-Process', assignee: 'Majd', deadline: '2027-01-10' }) },
          { rowNumber: 4, cells: row({ productName: 'Gamma 5 mg', status: 'Not-Started', assignee: 'Majd', deadline: '2027-01-10' }) },
        ],
      },
      { today: TODAY },
    );
    const cmc = res.report.review.filter((r) => r.kind === 'cmc');
    expect(cmc.map((r) => r.productName).sort()).toEqual(['Alpha 5 mg', 'Beta 5 mg']);
    expect(res.tasks.every((t) => !t.m.cmcReceived)).toBe(true);
  });
});
