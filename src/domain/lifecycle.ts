// Central task lifecycle. Every screen, metric, filter and report asks this module whether a task
// is planned (waiting for CMC), active (CMC received; labeling work and the labeling SLA run) or
// finished (completed, dropped, on hold, already fulfilled). Keep these rules in one place.
//
// - Planned ("Awaiting CMC"): still visible everywhere, but NOT counted as active work, workload,
//   labeling overdue or performance. A separate planning risk shows when the submission deadline
//   is close or has passed while CMC is still outstanding.
// - Active: starts on the CMC received date (or, for imported records with later progress but no
//   CMC date, on the first recorded step; such records are flagged for supervisor review and no
//   CMC date is invented).
// - Finished: never reactivated by recording a later CMC or milestone date (status overrides stage).
import { diffDays } from './dates';
import { deriveStage, isFinished, stepDone } from './stage';
import { MILESTONES, type ISODate, type Stage, type Task } from './types';

export type Lifecycle = 'planned' | 'active' | 'finished';

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = {
  planned: 'Planned · awaiting CMC',
  active: 'Active',
  finished: 'Finished',
};

export function lifecycleOfStage(stage: Stage): Lifecycle {
  if (isFinished(stage)) return 'finished';
  if (stage === 'Awaiting CMC') return 'planned';
  return 'active';
}

export function lifecycleOf(task: Pick<Task, 'status' | 'm'>): Lifecycle {
  return lifecycleOfStage(deriveStage(task).stage);
}

export const isActiveTask = (t: Pick<Task, 'status' | 'm'>) => lifecycleOf(t) === 'active';
export const isPlannedTask = (t: Pick<Task, 'status' | 'm'>) => lifecycleOf(t) === 'planned';

/**
 * The date the labeling clock started. CMC received date when present; otherwise the earliest
 * later milestone (imported records with progress but no CMC date). Never fabricated.
 */
export function activationDate(task: Pick<Task, 'm'>): { date?: ISODate; source: 'cmc' | 'inferred' | 'none' } {
  const cmc = task.m.cmcReceived;
  if (cmc?.date) return { date: cmc.date, source: 'cmc' };
  const later = MILESTONES.filter((k) => k !== 'cmcReceived')
    .map((k) => task.m[k]?.date)
    .filter((d): d is ISODate => !!d)
    .sort();
  if (later.length) return { date: later[0], source: 'inferred' };
  return { source: 'none' };
}

/** Labeling overdue: only active tasks, past their deadline. */
export function isLabelingOverdue(task: Pick<Task, 'deadline' | 'status' | 'm'>, today: ISODate): boolean {
  return !!task.deadline && isActiveTask(task) && today > task.deadline;
}

export function isLabelingDueSoon(task: Pick<Task, 'deadline' | 'status' | 'm'>, today: ISODate, days = 7): boolean {
  if (!task.deadline || !isActiveTask(task)) return false;
  const n = diffDays(today, task.deadline);
  return n >= 0 && n <= days;
}

export type PlanningRisk = 'deadline-passed' | 'deadline-near' | null;

/**
 * Submission / planning risk for tasks still waiting for CMC: the deadline is within `days`
 * (default 14) or has passed. Kept separate from labeling overdue so it never inflates SLA metrics.
 */
export function planningRisk(task: Pick<Task, 'deadline' | 'status' | 'm'>, today: ISODate, days = 14): PlanningRisk {
  if (!task.deadline || !isPlannedTask(task)) return null;
  const n = diffDays(today, task.deadline);
  if (n < 0) return 'deadline-passed';
  if (n <= days) return 'deadline-near';
  return null;
}

export type CmcAmbiguity = 'later-steps-without-cmc' | 'in-process-without-cmc' | null;

/**
 * Records whose CMC state can't be determined from the data. They are flagged for supervisor
 * review on import; nothing is guessed.
 */
export function cmcAmbiguity(task: Pick<Task, 'status' | 'm'>): CmcAmbiguity {
  const stage = deriveStage(task).stage;
  if (isFinished(stage)) return null;
  if (stepDone(task.m.cmcReceived)) return null;
  const laterDone = MILESTONES.some((k) => k !== 'cmcReceived' && stepDone(task.m[k]));
  if (laterDone) return 'later-steps-without-cmc';
  if (task.status === 'In-Process') return 'in-process-without-cmc';
  return null;
}

export const CMC_AMBIGUITY_MESSAGE: Record<Exclude<CmcAmbiguity, null>, string> = {
  'later-steps-without-cmc':
    'Later workflow steps are recorded but the CMC received date is empty. Counted as active from its first recorded step; please confirm the CMC date (none was invented).',
  'in-process-without-cmc':
    'Status says In-Process but no CMC received date or step is recorded. Kept as planned (awaiting CMC) until a supervisor confirms.',
};
