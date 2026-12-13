// Phase 1 sharing workflow without a server:
//  • members export "my updates" — only their own changes since the last sync;
//  • the supervisor merges one or more update files, sees a diff preview with conflicts,
//    and accepts. Newest change wins; conflicts are listed for review.
import { applyChanges, getField, sameValue } from '@/domain/changes';
import { canEditField } from '@/domain/permissions';
import { isMember, type ISOTime, type Task, type ThreadEntry, type User } from '@/domain/types';

export const UPDATES_KIND = 'labeling-hub-updates';

export interface UpdateChange {
  appId: string;
  productName: string;
  field: string;
  value: unknown;
  from: unknown;
  at: ISOTime;
  by: User;
}

export interface UpdatesFile {
  kind: typeof UPDATES_KIND;
  version: 1;
  user: User;
  exportedAt: ISOTime;
  since: ISOTime | null;
  changes: UpdateChange[];
}

const SKIP_FIELDS = new Set(['created']);

export function buildUpdatesFile(tasks: Task[], user: User, since: ISOTime | null, now: ISOTime = new Date().toISOString()): UpdatesFile {
  const changes: UpdateChange[] = [];
  for (const t of tasks) {
    const latest = new Map<string, UpdateChange>();
    for (const h of t.history) {
      if (h.by !== user || (since && h.at <= since) || SKIP_FIELDS.has(h.field)) continue;
      if (h.field === 'thread' || h.field === 'thread-') {
        changes.push({ appId: t.appId, productName: t.productName, field: h.field, value: h.to, from: null, at: h.at, by: h.by });
        continue;
      }
      const prev = latest.get(h.field);
      if (prev) {
        prev.value = h.to;
        prev.at = h.at;
      } else latest.set(h.field, { appId: t.appId, productName: t.productName, field: h.field, value: h.to, from: h.from, at: h.at, by: h.by });
    }
    // Drop changes that ended where they started (e.g. set then cleared)
    for (const c of latest.values()) if (!sameValue(c.from, c.value)) changes.push(c);
  }
  changes.sort((a, b) => a.at.localeCompare(b.at));
  return { kind: UPDATES_KIND, version: 1, user, exportedAt: now, since, changes };
}

export function parseUpdatesFile(text: string): UpdatesFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const f = data as Partial<UpdatesFile>;
  if (f?.kind !== UPDATES_KIND || !Array.isArray(f.changes) || !f.user) throw new Error('This is not a Labeling Hub updates file.');
  return f as UpdatesFile;
}

export type MergeStatus = 'apply' | 'same' | 'conflict' | 'missing' | 'not-permitted';

export interface MergeItem {
  key: string;
  change: UpdateChange;
  status: MergeStatus;
  current: unknown;
  /** For conflicts: which side is newer. */
  winner?: 'incoming' | 'current';
  conflictReason?: string;
  /** Default decision; the UI may toggle it. */
  apply: boolean;
}

export interface MergePreview {
  items: MergeItem[];
  perFile: { user: User; exportedAt: ISOTime; changes: number; tasks: number; conflicts: number }[];
  totals: { apply: number; conflicts: number; same: number; skipped: number; tasks: number };
}

export function previewMerge(tasks: Record<string, Task>, files: UpdatesFile[]): MergePreview {
  const items: MergeItem[] = [];
  const all = files.flatMap((f) => f.changes.map((c) => ({ c, file: f })));
  all.sort((a, b) => a.c.at.localeCompare(b.c.at));
  const lastIncoming = new Map<string, UpdateChange>();
  for (const { c } of all) if (c.field !== 'thread' && c.field !== 'thread-') lastIncoming.set(`${c.appId}|${c.field}`, c);

  all.forEach(({ c }, i) => {
    const key = `${i}|${c.appId}|${c.field}`;
    const task = tasks[c.appId];
    if (!task) {
      items.push({ key, change: c, status: 'missing', current: undefined, apply: false });
      return;
    }
    if (isMember(c.by) && !canEditField(c.by, task, c.field, c.value)) {
      items.push({ key, change: c, status: 'not-permitted', current: getField(task, c.field), apply: false, conflictReason: `${c.by} is not assigned to this task` });
      return;
    }
    if (c.field === 'thread') {
      const exists = task.thread.some((t) => t.id === (c.value as ThreadEntry)?.id);
      items.push({ key, change: c, status: exists ? 'same' : 'apply', current: undefined, apply: !exists });
      return;
    }
    if (c.field === 'thread-') {
      const exists = task.thread.some((t) => t.id === c.value);
      items.push({ key, change: c, status: exists ? 'apply' : 'same', current: undefined, apply: exists });
      return;
    }
    const current = getField(task, c.field);
    const newestIncoming = lastIncoming.get(`${c.appId}|${c.field}`);
    if (newestIncoming && newestIncoming !== c) {
      items.push({
        key,
        change: c,
        status: 'conflict',
        current,
        winner: 'current',
        conflictReason: `Superseded by a newer change from ${newestIncoming.by}`,
        apply: false,
      });
      return;
    }
    if (sameValue(current, c.value)) {
      items.push({ key, change: c, status: 'same', current, apply: false });
      return;
    }
    if (sameValue(current, c.from)) {
      items.push({ key, change: c, status: 'apply', current, apply: true });
      return;
    }
    // Both sides changed the field: newest wins.
    const masterEdits = task.history.filter((h) => h.field === c.field);
    const masterAt = masterEdits.length ? masterEdits[masterEdits.length - 1].at : undefined;
    const winner: 'incoming' | 'current' = !masterAt || c.at > masterAt ? 'incoming' : 'current';
    items.push({
      key,
      change: c,
      status: 'conflict',
      current,
      winner,
      conflictReason: masterAt
        ? `Also changed in the master by ${masterEdits[masterEdits.length - 1].by}`
        : 'The master value differs from what the sender started from',
      apply: winner === 'incoming',
    });
  });

  const perFile = files.map((f) => {
    const mine = items.filter((it) => f.changes.includes(it.change));
    return {
      user: f.user,
      exportedAt: f.exportedAt,
      changes: mine.filter((it) => it.status !== 'same').length,
      tasks: new Set(mine.filter((it) => it.status !== 'same').map((it) => it.change.appId)).size,
      conflicts: mine.filter((it) => it.status === 'conflict').length,
    };
  });
  return {
    items,
    perFile,
    totals: {
      apply: items.filter((i) => i.apply).length,
      conflicts: items.filter((i) => i.status === 'conflict').length,
      same: items.filter((i) => i.status === 'same').length,
      skipped: items.filter((i) => i.status === 'missing' || i.status === 'not-permitted').length,
      tasks: new Set(items.filter((i) => i.apply).map((i) => i.change.appId)).size,
    },
  };
}

/** Applies the accepted items; history keeps the original author and time. */
export function applyMerge(tasks: Record<string, Task>, items: MergeItem[]): { tasks: Record<string, Task>; applied: number; touched: string[] } {
  const next = { ...tasks };
  let applied = 0;
  const touched = new Set<string>();
  for (const it of [...items].filter((i) => i.apply).sort((a, b) => a.change.at.localeCompare(b.change.at))) {
    const t = next[it.change.appId];
    if (!t) continue;
    const res = applyChanges(t, [{ field: it.change.field, value: it.change.value }], it.change.by, it.change.at);
    if (res.history.length) {
      next[t.appId] = res.task;
      applied++;
      touched.add(t.appId);
    }
  }
  return { tasks: next, applied, touched: [...touched] };
}
