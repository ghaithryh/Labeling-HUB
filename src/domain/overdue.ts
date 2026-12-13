// Deadline / waiting / staleness logic. `today` is always injected (local date) for testability.
import { diffDays, diffWorkingDays, maxISO } from './dates';
import { deriveStage, isFinished } from './stage';
import { DOC_KEYS, MILESTONES, type ISODate, type Task } from './types';

export function isOverdue(task: Pick<Task, 'deadline' | 'status' | 'm'>, today: ISODate): boolean {
  if (!task.deadline) return false;
  if (isFinished(deriveStage(task).stage)) return false;
  return today > task.deadline;
}

/** Negative means overdue. */
export function daysUntilDeadline(task: Pick<Task, 'deadline'>, today: ISODate): number | null {
  return task.deadline ? diffDays(today, task.deadline) : null;
}

export function isDueSoon(task: Pick<Task, 'deadline' | 'status' | 'm'>, today: ISODate, days = 7): boolean {
  if (!task.deadline) return false;
  if (isFinished(deriveStage(task).stage)) return false;
  const n = diffDays(today, task.deadline);
  return n >= 0 && n <= days;
}

export function lastMilestoneDate(task: Pick<Task, 'm'>): ISODate | undefined {
  return maxISO(...MILESTONES.map((k) => task.m[k]?.date));
}

/** Days since the last recorded milestone, while the task waits on Design, SR or PV. */
export function daysWaiting(
  task: Pick<Task, 'm' | 'status' | 'requestDate'>,
  today: ISODate,
  workingDays = false,
): number | null {
  const { pendingWith } = deriveStage(task);
  if (pendingWith !== 'Design' && pendingWith !== 'SR' && pendingWith !== 'PV' && pendingWith !== 'SR & PV') return null;
  const last = lastMilestoneDate(task);
  if (!last) return null;
  return workingDays ? diffWorkingDays(last, today) : diffDays(last, today);
}

/** Last time anything happened on the task: a milestone date or a recorded edit. */
export function lastActivityDate(task: Pick<Task, 'm' | 'history' | 'requestDate' | 'thread'>): ISODate | undefined {
  const historyDates = task.history.map((h) => localDateOf(h.at));
  const threadDates = task.thread.map((t) => localDateOf(t.at));
  return maxISO(lastMilestoneDate(task), task.requestDate, ...historyDates, ...threadDates);
}

function localDateOf(iso: string): ISODate | undefined {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isStale(
  task: Pick<Task, 'm' | 'history' | 'requestDate' | 'thread' | 'status'>,
  today: ISODate,
  thresholdDays = 14,
): boolean {
  if (isFinished(deriveStage(task).stage)) return false;
  const last = lastActivityDate(task);
  if (!last) return false;
  return diffDays(last, today) >= thresholdDays;
}

export function totalDeliverables(task: Pick<Task, 'docs'>): number {
  return DOC_KEYS.reduce((s, k) => s + (Number(task.docs[k]) || 0), 0);
}
