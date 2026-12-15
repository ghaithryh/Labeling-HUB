// Second review (SR). The supervisor is the team's second reviewer: work is "sent to SR" when a
// labeling member records "Date sent to SR" (task level) or sends a deliverable for review.
// This module builds her review queue. Pure functions, unit-tested.
import { diffWorkingDays } from './dates';
import { applyDeliverableAction, taskDeliverables, type EffectiveDeliverable } from './deliverables';
import { deriveStage, isFinished, stepDone } from './stage';
import type { Deliverable, DocKey, ISODate, Task, User } from './types';

export interface ReviewItem {
  task: Task;
  /** Task-level second review requested (SR sent, response not yet recorded). */
  taskLevel: boolean;
  /** Deliverables currently "In review" (tracked, or implied by the task stage). */
  deliverables: EffectiveDeliverable[];
  /** When it was sent for review: SR sent date, else the earliest deliverable review date. */
  sentOn?: ISODate;
  /** Working days waiting (Sun–Thu), 0 when the send date is unknown. */
  days: number;
}

/** SR requested and not answered. An "NA" tag means no second review is needed. */
export function srPending(t: Pick<Task, 'm'>): boolean {
  const sent = t.m.srSent;
  if (!stepDone(sent) || sent?.tag === 'NA') return false;
  return !stepDone(t.m.srReceived);
}

export function reviewItem(t: Task, today: ISODate): ReviewItem | null {
  if (isFinished(deriveStage(t).stage)) return null;
  const taskLevel = srPending(t);
  const inReview = taskDeliverables(t).filter((d) => d.status === 'In review');
  const tracked = inReview.filter((d) => !d.implied);
  if (!taskLevel && tracked.length === 0) return null;
  const dates = [t.m.srSent?.date, ...tracked.map((d) => d.reviewSentAt)].filter((x): x is ISODate => !!x).sort();
  const sentOn = (taskLevel && t.m.srSent?.date) || dates[0];
  return { task: t, taskLevel, deliverables: inReview, sentOn, days: sentOn ? Math.max(0, diffWorkingDays(sentOn, today)) : 0 };
}

/** The supervisor's queue: oldest request first, then nearest deadline. */
export function reviewQueue(tasks: Task[], today: ISODate): ReviewItem[] {
  return tasks
    .map((t) => reviewItem(t, today))
    .filter((x): x is ReviewItem => !!x)
    .sort((a, b) => b.days - a.days || (a.task.deadline ?? '9999').localeCompare(b.task.deadline ?? '9999'));
}

/**
 * Field changes for "Review done": record the SR response date (task level) and return every
 * tracked deliverable that was in review to the team ("Review received" → In process).
 * Untracked (implied) deliverables follow the task stage on their own.
 */
export function reviewDoneChanges(item: ReviewItem, today: ISODate, by: User, at: string): { field: string; value: unknown }[] {
  const out: { field: string; value: unknown }[] = [];
  if (item.taskLevel) out.push({ field: 'm.srReceived', value: { date: today } });
  for (const d of item.deliverables) {
    if (d.implied) continue;
    const next: Deliverable = applyDeliverableAction(d, 'reviewBack', today, by, at);
    out.push({ field: `dl.${d.key as DocKey}`, value: next });
  }
  return out;
}

/** Reviews answered in [from, to] (task-level SR responses). */
export function reviewsDone(tasks: Task[], from: ISODate, to: ISODate): number {
  return tasks.filter((t) => {
    const d = t.m.srReceived?.date;
    return !!d && d >= from && d <= to;
  }).length;
}
