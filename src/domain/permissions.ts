// Phase 1 permission rules. Identity is chosen, not authenticated: these rules prevent
// accidents (typing into a colleague's row), they are not a security boundary.
import { SUPERVISOR, type Task, type User } from './types';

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

export function canEditField(user: User | null | undefined, task: Pick<Task, 'assignee'>, field: string): boolean {
  if (!canEditTask(user, task)) return false;
  if (SUPERVISOR_ONLY_FIELDS.has(field)) return isSupervisor(user);
  return true;
}

export function viewOnlyReason(user: User | null | undefined, task: Pick<Task, 'assignee'>): string | null {
  if (canEditTask(user, task)) return null;
  return task.assignee ? `View only — assigned to ${task.assignee}` : 'View only — unassigned';
}
