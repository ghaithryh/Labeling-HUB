import { describe, expect, it } from 'vitest';
import { threeWayMerge, checkVersion } from '@/sync/merge';
import { applySendResult, backoffSeconds, dueOps, syncSummary, MAX_ATTEMPTS, type SyncOp } from '@/sync/queue';
import { buildRowWrites, changedRows, deliverableFillWrites, rowOfAppId } from '@/sync/excelPatch';
import { LIST_COLUMNS, listFieldsToDeliverables, taskToListFields } from '@/sync/listSchema';
import { findDuplicates, normalizeProduct } from '@/domain/duplicates';
import { emptyDocs, type Task } from '@/domain/types';

function task(over: Partial<Task> = {}): Task {
  return { appId: 't1', productName: 'Testol 50 mg/5 ml Oral Suspension', countries: ['Oman', 'UAE'], submissionType: 'Renewal', docs: emptyDocs(), status: 'Not-Started', m: {}, cycles: [], thread: [], history: [], updatedAt: '2026-12-01T00:00:00Z', ...over };
}

describe('three-way merge', () => {
  it('merges non-overlapping edits and flags real conflicts without overwriting', () => {
    const base = { status: 'In-Process', deadline: '2027-01-10', 'dl.spc': 'In process' };
    const local = { ...base, status: 'Mock-up cycle', 'dl.spc': 'Completed' };
    const remote = { ...base, deadline: '2027-01-20', 'dl.spc': 'In review' };
    const r = threeWayMerge({ base, local, remote });
    expect(r.merged).toEqual({ status: 'Mock-up cycle', deadline: '2027-01-20', 'dl.spc': 'In review' });
    expect(r.toRemote).toEqual(['status']);
    expect(r.conflicts).toEqual([{ field: 'dl.spc', base: 'In process', local: 'Completed', remote: 'In review' }]);
  });
  it('newest-wins only when the policy says so', () => {
    const r = threeWayMerge({ base: { a: 1 }, local: { a: 2 }, remote: { a: 3 }, localAt: '2026-12-13T10:00:00Z', remoteAt: '2026-12-13T09:00:00Z', policy: 'newest-wins' });
    expect(r.merged.a).toBe(2);
    expect(r.toRemote).toEqual(['a']);
    expect(r.conflicts).toHaveLength(0);
  });
  it('checks versions for optimistic concurrency', () => {
    expect(checkVersion(4, 4)).toBe('ok');
    expect(checkVersion(4, 5)).toBe('stale');
  });
});

describe('sync queue', () => {
  const op: SyncOp = { id: 'o1', recordId: 't1', baseVersion: 3, patch: { status: 'Completed' }, by: 'Ghaith', createdAt: '2026-12-13T08:00:00Z', attempts: 0, status: 'pending' };
  const now = new Date('2026-12-13T08:00:00Z');
  it('completes on success, parks conflicts, retries transient errors with backoff', () => {
    expect(applySendResult(op, { status: 200 }, now).status).toBe('done');
    expect(applySendResult(op, { status: 412 }, now).status).toBe('conflict');
    const r = applySendResult(op, { status: 429, retryAfter: 30 }, now);
    expect(r).toMatchObject({ status: 'pending', attempts: 1, nextAttemptAt: '2026-12-13T08:00:30.000Z' });
    expect(applySendResult(op, { status: 503 }, now).nextAttemptAt).toBe('2026-12-13T08:00:02.000Z');
    expect(applySendResult({ ...op, attempts: MAX_ATTEMPTS - 1 }, { status: 503 }, now).status).toBe('failed');
    expect(applySendResult(op, { status: 403 }, now).status).toBe('failed');
    expect(backoffSeconds(20)).toBe(900);
  });
  it('picks due operations in order and summarises state', () => {
    const later = { ...op, id: 'o2', createdAt: '2026-12-13T08:01:00Z', nextAttemptAt: '2026-12-13T09:00:00Z', attempts: 1 };
    expect(dueOps([later, op], now).map((o) => o.id)).toEqual(['o1']);
    expect(syncSummary([op]).state).toBe('syncing');
    expect(syncSummary([later]).state).toBe('retrying');
    expect(syncSummary([{ ...op, status: 'conflict' }]).state).toBe('attention');
    expect(syncSummary([{ ...op, status: 'done' }]).state).toBe('synced');
  });
});

describe('Excel writes', () => {
  it('finds rows by permanent App ID and refuses duplicates', () => {
    expect(rowOfAppId(['a1', 'b2', 'c3'], 'b2')).toBe(3);
    expect(rowOfAppId(['a1', 'b2', 'b2'], 'b2')).toBeNull();
    expect(rowOfAppId(['a1'], 'zz')).toBeNull();
  });
  it('writes only changed cells, never neighbours', () => {
    const w = buildRowWrites("Plan's sheet", 12, new Map<number, unknown>([[13, 2], [14, 1], [16, 3], [39, 'SPC: In process']]));
    expect(w).toEqual([
      { address: "'Plan''s sheet'!N12:O12", values: [[2, 1]] },
      { address: "'Plan''s sheet'!Q12", values: [[3]] },
      { address: "'Plan''s sheet'!AN12", values: [['SPC: In process']] },
    ]);
  });
  it('emits status colour writes only for deliverables that changed', () => {
    const f = deliverableFillWrites('S', 5, { spc: 'In process', pil: 'Completed' }, { spc: 'Mock-up cycle', pil: 'Completed', box: 'In review' });
    expect(f).toEqual([
      { address: "'S'!N5", color: '#FFFF00' },
      { address: "'S'!R5", color: '#FA43CF' },
    ]);
  });
  it('detects changed rows from the explicit status column', () => {
    expect(changedRows(new Map([['a', 'SPC: In process'], ['b', 'x']]), new Map([['a', 'SPC: Completed'], ['b', 'x'], ['c', 'new']]))).toEqual(['a', 'c']);
  });
});

describe('SharePoint list mapping', () => {
  it('has a unique, indexed permanent id and maps deliverables both ways', () => {
    const id = LIST_COLUMNS.find((c) => c.name === 'AppId')!;
    expect(id).toMatchObject({ unique: true, indexed: true, required: true });
    const t = task({ docs: { ...emptyDocs(), spc: 2 }, dl: { spc: { status: 'In process' } } });
    const f = taskToListFields(t, normalizeProduct);
    expect(f).toMatchObject({ AppId: 't1', SpcQty: 2, SpcStatus: 'In process', CmcReceived: null });
    expect(listFieldsToDeliverables(f)).toEqual({ spc: { status: 'In process' } });
  });
});

describe('duplicate detection', () => {
  it('normalises product names', () => {
    expect(normalizeProduct('Testol 50MG/5 ML  Oral  Suspension')).toBe(normalizeProduct('testol 50 mg/5ml oral suspension'));
  });
  it('flags duplicates and possible duplicates, without touching records', () => {
    const tasks = [task(), task({ appId: 't2', countries: ['Jordan'] }), task({ appId: 't3', submissionType: 'Name change', countries: ['UAE'] }), task({ appId: 't4', productName: 'Other 5 mg' })];
    const m = findDuplicates({ productName: 'testol 50mg/5ml oral suspension', countries: ['UAE'], submissionType: 'renewal' }, tasks);
    expect(m.map((x) => [x.task.appId, x.level])).toEqual([
      ['t1', 'duplicate'],
      ['t2', 'possible'],
      ['t3', 'possible'],
    ]);
    expect(findDuplicates({ productName: 'Testol 50 mg/5 ml Oral Suspension', countries: ['UAE'], submissionType: 'Renewal' }, tasks, 't1').find((x) => x.task.appId === 't1')).toBeUndefined();
  });
});
