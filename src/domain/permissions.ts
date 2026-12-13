// Phase 1 permission rules. Identity is chosen, not authenticated: these rules prevent
// accidents (typing into a colleague's row), they are not a security boundary.
import { SUPERVISOR, type Deliverable, type DocKey, type Task, type User } from './types';

export function isSupervisor(user?: User | null): boolean {
  return user === SUPERVISOR;
}

export function canEditTask(user: User | null | undefined, task: Pick<Task, 'assignee'>): boolean {
  if (!user) return false;
  return isSupervisor(user) || task.assignee === user;
}

/** Create, assign, reassign, delete, bulk-edit. */
export function canManageTasks(user?: User | null): boolean {
  return isSupervisor(user);
}

export function canMergeTeamUpdates(user?: User | null): boolean {
  return isSupervisor(user);
}

/** Fields only the supervisor may change, even on a member's own task. */
export const SUPERVISOR_ONLY_FIELDS = new Set(['assignee']);

/**
 * Who may change a deliverable: the supervisor, the task's labeling person, or the person the
 * deliverable is assigned to.
 */
export function canEditDeliverable(user: User | null | undefined, task: Pick<Task, 'assignee' | 'dl'>, key: DocKey): boolean {
  if (!user) return false;
  if (isSupervisor(user) || task.assignee === user) return true;
  return task.dl?.[key]?.assignee === user;
}

/** Reassigning a deliverable: supervisor or the task's labeling person. */
export function canReassignDeliverable(user: User | null | undefined, task: Pick<Task, 'assignee'>): boolean {
  return !!user && (isSupervisor(user) || task.assignee === user);
}

/**
 * Path-aware check used by the store and the updates merge. `value` is the new value, needed for
 * deliverable records (an assignee change needs reassign rights).
 */
export function canEditField(user: User | null | undefined, task: Pick<Task, 'assignee' | 'dl'>, field: string, value?: unknown): boolean {
  if (field.startsWith('dl.')) {
    const key = field.slice(3) as DocKey;
    if (!canEditDeliverable(user, task, key)) return false;
    const before = task.dl?.[key]?.assignee;
    const after = (value as Deliverable | undefined)?.assignee;
    if (before !== after && !canReassignDeliverable(user, task)) return false;
    return true;
  }
  if (!canEditTask(user, task)) return false;
  if (SUPERVISOR_ONLY_FIELDS.has(field)) return isSupervisor(user);
  return true;
}

export function viewOnlyReason(user: User | null | undefined, task: Pick<Task, 'assignee'>): string | null {
  if (canEditTask(user, task)) return null;
  return task.assignee ? `View only — assigned to ${task.assignee}` : 'View only — unassigned';
}
