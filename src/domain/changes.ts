// Field-level change application shared by the store (edits, undo) and the merge logic.
// A field is addressed by a path: "status", "docs.pil", "m.srSent", "thread" (append), "raw.deadline".
import type { HistoryEntry, ISOTime, Task, ThreadEntry, User } from './types';

export interface FieldChange {
  field: string;
  value: unknown;
}

export function getField(task: Task, field: string): unknown {
  if (field === 'thread') return undefined;
  const [head, sub] = field.split('.') as [keyof Task, string | undefined];
  if (sub === undefined) return task[head];
  const container = task[head] as Record<string, unknown> | undefined;
  return container ? container[sub] : undefined;
}

function clean<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

/** Returns a new task with the value set (does not touch history). */
export function setField(task: Task, field: string, value: unknown): Task {
  if (field === 'thread') {
    const entry = value as ThreadEntry;
    if (task.thread.some((t) => t.id === entry.id)) return task;
    return { ...task, thread: [...task.thread, entry].sort((a, b) => a.at.localeCompare(b.at)) };
  }
  if (field === 'thread-') {
    const id = value as string;
    return { ...task, thread: task.thread.filter((t) => t.id !== id) };
  }
  const [head, sub] = field.split('.') as [keyof Task, string | undefined];
  if (sub === undefined) {
    const next = { ...task, [head]: value } as Task;
    return clean(next);
  }
  const container = { ...((task[head] as Record<string, unknown> | undefined) ?? {}) };
  if (value === undefined || value === null || value === '') delete container[sub];
  else container[sub] = value;
  const next = { ...task, [head]: container } as Task;
  if (head === 'raw' && Object.keys(container).length === 0) delete next.raw;
  return next;
}

export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if ((a == null || a === '') && (b == null || b === '')) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Apply changes, recording one history entry per changed field. Unchanged values are skipped. */
export function applyChanges(
  task: Task,
  changes: FieldChange[],
  by: User,
  at: ISOTime = new Date().toISOString(),
  opts: { recordHistory?: boolean } = {},
): { task: Task; history: HistoryEntry[] } {
  let next = task;
  const history: HistoryEntry[] = [];
  for (const c of changes) {
    const from = c.field === 'thread' || c.field === 'thread-' ? null : getField(next, c.field);
    if (c.field !== 'thread' && c.field !== 'thread-' && sameValue(from, c.value)) continue;
    next = setField(next, c.field, c.value);
    history.push({ by, at, field: c.field, from: from ?? null, to: c.value ?? null });
  }
  if (!history.length) return { task, history };
  if (opts.recordHistory !== false) next = { ...next, history: [...next.history, ...history] };
  next = { ...next, updatedAt: at, updatedBy: by };
  return { task: next, history };
}

const FIELD_LABELS: Record<string, string> = {
  productName: 'Product name',
  countries: 'Country',
  submissionType: 'Type of submission',
  raDivision: 'RA Division',
  raPerson: 'RA person',
  assignee: 'Labeling person',
  month: 'Month',
  priority: 'Priority',
  requestDate: 'Request date',
  deadline: 'Deadline',
  actualDate: 'Actual date',
  completionDate: 'Completion date',
  status: 'Status',
  archived: 'Archived',
  braille: 'Braille',
  qrCode: 'QR code',
  notes: 'Notes',
  comments: 'Comments',
  addsOn: 'Adds on/DL',
  thread: 'Note added',
  'thread-': 'Note removed',
  cycles: 'Review rounds',
  'docs.spc': 'SPC',
  'docs.pil': 'PIL',
  'docs.apil': 'aPIL',
  'docs.designedPil': 'Designed PIL',
  'docs.box': 'Box/label',
  'docs.jl': 'JL',
  'docs.tf': 'TF',
  'dl.spc': 'SPC deliverable',
  'dl.pil': 'PIL deliverable',
  'dl.apil': 'aPIL deliverable',
  'dl.designedPil': 'Designed PIL deliverable',
  'dl.box': 'Box/label deliverable',
  'dl.jl': 'JL deliverable',
  'dl.tf': 'TF deliverable',
  'm.cmcReceived': 'CMC received',
  'm.designRequested': 'Mockup request sent',
  'm.mockupReceived': 'Mockup received',
  'm.srSent': 'Sent to SR',
  'm.srReceived': 'SR received',
  'm.pvSent': 'Sent to PV',
  'm.pvReceived': 'PV received',
  'm.uploadRequested': 'Sent for upload',
  'm.uploaded': 'Mockup uploaded',
  created: 'Task created',
};

export function fieldLabel(field: string): string {
  if (field.startsWith('raw.')) return `Original value (${FIELD_LABELS[field.slice(4)] ?? field.slice(4)})`;
  return FIELD_LABELS[field] ?? field;
}
