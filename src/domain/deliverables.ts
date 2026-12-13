// Individual deliverable tracking. A task (product × countries × submission) holds several
// deliverables (SPC, PIL, Designed PIL, aPIL, Box/label, JL, TF), each with its own status,
// assignee, dates and history. Task counts and deliverable counts are always kept separate.
import { deriveStage } from './stage';
import type { Tone } from './stage';
import {
  DOC_KEYS,
  DOC_LABELS,
  type Deliverable,
  type DeliverableStatus,
  type DocKey,
  type ISODate,
  type HistoryEntry,
  type Member,
  type Task,
  type User,
} from './types';

/**
 * Status → colour, following the team workbook:
 *  purple = In process, yellow = Mock-up cycle (user-confirmed); green = Completed,
 *  pink = with SR/PV for review, orange = On hold / Dropped, blue = Already fulfilled
 *  (the workbook's status colour code). Anything else is flagged, never guessed.
 */
export const DELIVERABLE_TONE: Record<DeliverableStatus, Tone | 'neutral'> = {
  'Not started': 'neutral',
  'In process': 'violet',
  'Mock-up cycle': 'yellow',
  'In review': 'pink',
  'On hold': 'orange',
  Dropped: 'orange',
  Completed: 'green',
  'Already fulfilled': 'blue',
};

/** Short text used on chips (with an icon, so colour is never the only cue). */
export const DELIVERABLE_SHORT: Record<DeliverableStatus, string> = {
  'Not started': 'Not started',
  'In process': 'In process',
  'Mock-up cycle': 'Mock-up',
  'In review': 'In review',
  'On hold': 'On hold',
  Dropped: 'Dropped',
  Completed: 'Done',
  'Already fulfilled': 'Fulfilled',
};

/** Canonical Excel fills written on export (and recognised on import). */
export const DELIVERABLE_FILL: Partial<Record<DeliverableStatus, string>> = {
  'In process': '7030A0',
  'Mock-up cycle': 'FFFF00',
  'In review': 'FA43CF',
  'On hold': 'FFC000',
  Dropped: 'FFC000',
  Completed: '92D050',
  'Already fulfilled': '00B0F0',
};

export const DONE_STATUSES: DeliverableStatus[] = ['Completed', 'Already fulfilled'];
export const CLOSED_STATUSES: DeliverableStatus[] = ['Completed', 'Already fulfilled', 'Dropped'];
export const WORKING_STATUSES: DeliverableStatus[] = ['In process', 'Mock-up cycle', 'In review'];

export interface EffectiveDeliverable extends Deliverable {
  id: string;
  parentId: string;
  key: DocKey;
  type: string;
  quantity: number;
  /** No explicit record: status implied from the task (no dates are implied). */
  implied: boolean;
  assignee?: Member;
}

/** Deliverable types that apply to a task: a quantity in the plan, or an explicit record. */
export function deliverableKeys(task: Pick<Task, 'docs' | 'dl'>): DocKey[] {
  return DOC_KEYS.filter((k) => (Number(task.docs[k]) || 0) > 0 || !!task.dl?.[k]);
}

function impliedStatus(task: Pick<Task, 'status' | 'm'>): DeliverableStatus {
  const { stage } = deriveStage(task);
  if (stage === 'Completed') return 'Completed';
  if (stage === 'Already fulfilled') return 'Already fulfilled';
  if (stage === 'Dropped') return 'Dropped';
  if (stage === 'On hold') return 'On hold';
  return 'Not started';
}

export function effectiveDeliverable(task: Pick<Task, 'appId' | 'docs' | 'dl' | 'status' | 'm' | 'assignee'>, key: DocKey): EffectiveDeliverable {
  const rec = task.dl?.[key];
  const base = {
    id: `${task.appId}:${key}`,
    parentId: task.appId,
    key,
    type: DOC_LABELS[key],
    quantity: Number(task.docs[key]) || 0,
  };
  if (rec) return { ...rec, ...base, assignee: rec.assignee ?? task.assignee, implied: false };
  return { ...base, status: impliedStatus(task), assignee: task.assignee, implied: true };
}

export function taskDeliverables(task: Pick<Task, 'appId' | 'docs' | 'dl' | 'status' | 'm' | 'assignee'>): EffectiveDeliverable[] {
  return deliverableKeys(task).map((k) => effectiveDeliverable(task, k));
}

export interface DeliverableProgress {
  /** Deliverable types on the task (never multiplied by quantity, never counted as tasks). */
  total: number;
  done: number;
  working: number;
  /** Number of documents (sum of quantities), kept separate from the type count. */
  quantity: number;
  quantityDone: number;
}

/** "3 of 5 completed". Dropped deliverables don't count towards the total. Never completes the task. */
export function deliverableProgress(task: Pick<Task, 'appId' | 'docs' | 'dl' | 'status' | 'm' | 'assignee'>): DeliverableProgress {
  const list = taskDeliverables(task).filter((d) => d.status !== 'Dropped');
  const done = list.filter((d) => DONE_STATUSES.includes(d.status));
  return {
    total: list.length,
    done: done.length,
    working: list.filter((d) => WORKING_STATUSES.includes(d.status)).length,
    quantity: list.reduce((s, d) => s + d.quantity, 0),
    quantityDone: done.reduce((s, d) => s + d.quantity, 0),
  };
}

export type DeliverableAction = 'start' | 'mockup' | 'review' | 'reviewBack' | 'complete' | 'hold' | 'reopen';

export const DELIVERABLE_ACTION_LABEL: Record<DeliverableAction, string> = {
  start: 'Start',
  mockup: 'Mock-up cycle',
  review: 'Send for review',
  reviewBack: 'Review received',
  complete: 'Complete',
  hold: 'Put on hold',
  reopen: 'Reopen',
};

/** Actions offered from a status (the "Correct" editor can always set anything). */
export function availableActions(status: DeliverableStatus): DeliverableAction[] {
  switch (status) {
    case 'Not started':
      return ['start', 'mockup', 'complete', 'hold'];
    case 'In process':
      return ['mockup', 'review', 'complete', 'hold'];
    case 'Mock-up cycle':
      return ['review', 'complete', 'start', 'hold'];
    case 'In review':
      return ['reviewBack', 'mockup', 'complete', 'hold'];
    case 'On hold':
    case 'Dropped':
      return ['reopen'];
    case 'Completed':
    case 'Already fulfilled':
      return ['reopen'];
  }
}

/**
 * Next record after a quick action. Only the date of the action itself is stamped (today, by the
 * person acting); earlier dates are never back-filled.
 */
export function applyDeliverableAction(cur: EffectiveDeliverable, action: DeliverableAction, today: ISODate, by: User, at: string): Deliverable {
  const rec: Deliverable = stripEffective(cur);
  const next: Deliverable = { ...rec, updatedAt: at, updatedBy: by };
  switch (action) {
    case 'start':
      next.status = 'In process';
      next.startedAt ??= today;
      break;
    case 'mockup':
      next.status = 'Mock-up cycle';
      next.mockupAt = today;
      break;
    case 'review':
      next.status = 'In review';
      next.reviewSentAt = today;
      break;
    case 'reviewBack':
      next.status = 'In process';
      next.reviewBackAt = today;
      break;
    case 'complete':
      next.status = 'Completed';
      next.completedAt = today;
      break;
    case 'hold':
      next.status = 'On hold';
      break;
    case 'reopen':
      next.status = 'In process';
      delete next.completedAt;
      break;
  }
  return next;
}

/** Drop the derived fields so only the stored record remains. */
export function stripEffective(d: EffectiveDeliverable | Deliverable): Deliverable {
  const { id: _i, parentId: _p, key: _k, type: _t, quantity: _q, implied: _m, ...rest } = d as EffectiveDeliverable;
  void _i;
  void _p;
  void _k;
  void _t;
  void _q;
  void _m;
  const out = { ...rest } as Deliverable;
  for (const k of Object.keys(out) as (keyof Deliverable)[]) if (out[k] === undefined || out[k] === '') delete out[k];
  return out;
}

export { canEditDeliverable, canReassignDeliverable } from './permissions';

export function deliverableHistory(task: Pick<Task, 'history'>, key: DocKey): HistoryEntry[] {
  return task.history.filter((h) => h.field === `dl.${key}` || h.field === `docs.${key}`);
}

/** One-line description of a deliverable record change, for activity feeds. */
export function describeDeliverableChange(from: unknown, to: unknown): string {
  const a = (from ?? {}) as Partial<Deliverable>;
  const b = (to ?? {}) as Partial<Deliverable>;
  const parts: string[] = [];
  if (a.status !== b.status) parts.push(`${a.status ?? 'untracked'} → ${b.status ?? 'untracked'}`);
  if (a.assignee !== b.assignee) parts.push(`assignee ${a.assignee ?? '—'} → ${b.assignee ?? '—'}`);
  for (const [k, label] of [
    ['startedAt', 'started'],
    ['mockupAt', 'mock-up'],
    ['reviewSentAt', 'review sent'],
    ['reviewBackAt', 'review back'],
    ['completedAt', 'completed'],
  ] as const) {
    if (a[k] !== b[k]) parts.push(`${label} ${b[k] ?? 'cleared'}`);
  }
  if (a.note !== b.note) parts.push('note edited');
  return parts.join(' · ') || 'updated';
}

export interface DeliverableRow {
  task: Task;
  d: EffectiveDeliverable;
}

/** Flatten deliverables across tasks (for "Currently working on", filters and counts). */
export function flattenDeliverables(tasks: Task[]): DeliverableRow[] {
  const out: DeliverableRow[] = [];
  for (const task of tasks) for (const d of taskDeliverables(task)) out.push({ task, d });
  return out;
}

/** Explicit, machine-readable status text for the workbook's status column (Excel sync). */
export function deliverableStatusText(task: Pick<Task, 'appId' | 'docs' | 'dl' | 'status' | 'm' | 'assignee'>): string {
  return DOC_KEYS.filter((k) => task.dl?.[k])
    .map((k) => {
      const d = task.dl![k]!;
      const bits = [`${DOC_LABELS[k]}: ${d.status}`];
      if (d.assignee) bits.push(d.assignee);
      if (d.startedAt) bits.push(`started ${d.startedAt}`);
      if (d.mockupAt) bits.push(`mock-up ${d.mockupAt}`);
      if (d.reviewSentAt) bits.push(`review sent ${d.reviewSentAt}`);
      if (d.reviewBackAt) bits.push(`review back ${d.reviewBackAt}`);
      if (d.completedAt) bits.push(`completed ${d.completedAt}`);
      return bits.join(' · ');
    })
    .join(' | ');
}

const LABEL_TO_KEY = new Map(DOC_KEYS.map((k) => [DOC_LABELS[k].toLowerCase(), k]));
const STATUS_LOOKUP = new Map<string, DeliverableStatus>(
  (['Not started', 'In process', 'Mock-up cycle', 'In review', 'On hold', 'Dropped', 'Completed', 'Already fulfilled'] as DeliverableStatus[]).map((s) => [
    s.toLowerCase(),
    s,
  ]),
);

/** Parse the status column back (the inverse of deliverableStatusText). Unknown parts are reported. */
export function parseDeliverableStatusText(text: string, members: readonly string[]): { dl: Partial<Record<DocKey, Deliverable>>; problems: string[] } {
  const dl: Partial<Record<DocKey, Deliverable>> = {};
  const problems: string[] = [];
  for (const part of text.split('|').map((p) => p.trim()).filter(Boolean)) {
    const m = /^([^:]+):\s*(.+)$/.exec(part);
    if (!m) {
      problems.push(part);
      continue;
    }
    const key = LABEL_TO_KEY.get(m[1].trim().toLowerCase());
    const bits = m[2].split('·').map((b) => b.trim());
    const status = STATUS_LOOKUP.get((bits.shift() ?? '').toLowerCase());
    if (!key || !status) {
      problems.push(part);
      continue;
    }
    const rec: Deliverable = { status };
    for (const b of bits) {
      const dm = /^(started|mock-up|review sent|review back|completed)\s+(\d{4}-\d{2}-\d{2})$/.exec(b);
      if (dm) {
        const field = { started: 'startedAt', 'mock-up': 'mockupAt', 'review sent': 'reviewSentAt', 'review back': 'reviewBackAt', completed: 'completedAt' }[dm[1]] as keyof Deliverable;
        (rec as unknown as Record<string, string>)[field] = dm[2];
      } else if (members.includes(b)) rec.assignee = b as Member;
      else problems.push(`${m[1]}: ${b}`);
    }
    dl[key] = rec;
  }
  return { dl, problems };
}
