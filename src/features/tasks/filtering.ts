import { compareISO, parseISO } from '@/domain/dates';
import { STAGES, type Task } from '@/domain/types';
import type { Derived } from '@/store/derived';
import type { SavedView, TaskFilters } from '@/store/types';
import { isSupervisor } from '@/domain/permissions';
import { taskDeliverables } from '@/domain/deliverables';
import type { User } from '@/domain/types';

export const SAVED_VIEWS: { id: SavedView; label: string }[] = [
  { id: 'open', label: 'All open' },
  { id: 'active', label: 'Active (CMC received)' },
  { id: 'planned', label: 'Awaiting CMC' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'month', label: 'This month' },
  { id: 'completed', label: 'Completed' },
  { id: 'cycle', label: 'Mock-up cycle' },
  { id: 'all', label: 'Everything' },
];

export const FLAG_FILTERS: { id: string; label: string }[] = [
  { id: 'overdue', label: 'Overdue' },
  { id: 'dueSoon', label: 'Due soon' },
  { id: 'waiting', label: 'Waiting on others' },
  { id: 'action', label: 'Needs my action' },
  { id: 'stale', label: 'Stale' },
  { id: 'planningRisk', label: 'Planning risk (awaiting CMC)' },
  { id: 'cmcFlag', label: 'CMC needs supervisor check' },
  { id: 'review', label: 'Has unresolved import value' },
];

export function matchesView(view: SavedView, t: Task, d: Derived, today: string): boolean {
  switch (view) {
    case 'open':
      return !d.finished;
    case 'active':
      return d.active;
    case 'planned':
      return d.planned;
    case 'overdue':
      return d.overdue;
    case 'month': {
      const { m } = parseISO(today);
      return t.month === m || (!!t.deadline && t.deadline.slice(0, 7) === today.slice(0, 7));
    }
    case 'completed':
      return d.stage === 'Completed';
    case 'cycle':
      return t.status === 'Mock-up cycle';
    default:
      return true;
  }
}

export function searchText(t: Task): string {
  return [t.productName, t.countries.join(' '), t.submissionType, t.raPerson, t.assignee, t.raDivision, t.notes, t.comments, t.status, t.addsOn]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function applyFilters(tasks: Task[], derived: Map<string, Derived>, f: TaskFilters, view: SavedView, today: string): Task[] {
  const q = f.search.trim().toLowerCase();
  const terms = q ? q.split(/\s+/) : [];
  return tasks.filter((t) => {
    const d = derived.get(t.appId)!;
    if (!d) return false;
    if (!matchesView(view, t, d, today)) return false;
    if (terms.length) {
      const hay = searchText(t);
      if (!terms.every((term) => hay.includes(term))) return false;
    }
    if (f.status.length && !f.status.includes(t.status)) return false;
    if (f.stage.length && !f.stage.includes(d.stage)) return false;
    if (f.country.length && !t.countries.some((c) => f.country.includes(c))) return false;
    if (f.type.length && !f.type.includes(t.submissionType)) return false;
    if (f.month.length && !f.month.includes(t.month ?? -1)) return false;
    if (f.division.length && !f.division.includes(t.raDivision ?? '')) return false;
    if (f.raPerson.length && !f.raPerson.includes(t.raPerson ?? '')) return false;
    if (f.assignee.length && !f.assignee.includes(t.assignee ?? '')) return false;
    const dlType = f.dlType ?? [];
    const dlStatus = f.dlStatus ?? [];
    if (dlType.length || dlStatus.length) {
      const list = taskDeliverables(t).filter((x) => !dlType.length || dlType.includes(x.key));
      if (!list.length) return false;
      if (dlStatus.length && !list.some((x) => dlStatus.includes(x.status))) return false;
    }
    for (const flag of f.flags) {
      if (flag === 'overdue' && !d.overdue) return false;
      if (flag === 'dueSoon' && !d.dueSoon) return false;
      if (flag === 'waiting' && !(d.pendingWith === 'Design' || d.pendingWith === 'SR' || d.pendingWith === 'PV' || d.pendingWith === 'SR & PV')) return false;
      if (flag === 'action' && !(d.active && d.pendingWith === 'Labeling')) return false;
      if (flag === 'stale' && !d.stale) return false;
      if (flag === 'planningRisk' && !d.planningRisk) return false;
      if (flag === 'cmcFlag' && !d.cmcFlag) return false;
      if (flag === 'review' && !t.raw) return false;
    }
    return true;
  });
}

export function countActiveFilters(f: TaskFilters): number {
  return f.status.length + f.stage.length + f.country.length + f.type.length + f.month.length + f.division.length + f.raPerson.length + f.assignee.length + f.flags.length + (f.dlType?.length ?? 0) + (f.dlStatus?.length ?? 0);
}

const stageIndex = new Map(STAGES.map((s, i) => [s, i]));

export function sortTasks(tasks: Task[], derived: Map<string, Derived>, key: string, dir: 'asc' | 'desc'): Task[] {
  const mul = dir === 'asc' ? 1 : -1;
  const cmp = (a: Task, b: Task): number => {
    const da = derived.get(a.appId)!;
    const db = derived.get(b.appId)!;
    switch (key) {
      case 'product':
        return a.productName.localeCompare(b.productName) * mul;
      case 'countries':
        return (a.countries[0] ?? '').localeCompare(b.countries[0] ?? '') * mul;
      case 'type':
        return a.submissionType.localeCompare(b.submissionType) * mul;
      case 'stage':
        return ((stageIndex.get(da.stage) ?? 0) - (stageIndex.get(db.stage) ?? 0)) * mul;
      case 'status':
        return a.status.localeCompare(b.status) * mul;
      case 'assignee':
        return (a.assignee ?? '').localeCompare(b.assignee ?? '') * mul;
      case 'docs':
        return (da.deliverables - db.deliverables) * mul;
      case 'month':
        return ((a.month ?? 99) - (b.month ?? 99)) * mul;
      case 'division':
        return (a.raDivision ?? '').localeCompare(b.raDivision ?? '') * mul;
      case 'raPerson':
        return (a.raPerson ?? '').localeCompare(b.raPerson ?? '') * mul;
      case 'request':
        return compareISO(a.requestDate, b.requestDate) * mul;
      case 'waiting':
        return ((da.waiting ?? -1) - (db.waiting ?? -1)) * mul;
      case 'priority':
        return (a.priority ?? 'zz').localeCompare(b.priority ?? 'zz') * mul;
      case 'deadline':
      default: {
        // Finished tasks sink to the bottom when sorting by deadline
        if (da.finished !== db.finished) return da.finished ? 1 : -1;
        return compareISO(a.deadline, b.deadline) * mul;
      }
    }
  };
  return [...tasks].sort((a, b) => cmp(a, b) || (a.sourceRow ?? 0) - (b.sourceRow ?? 0));
}

/** The base set a user sees on "My Tasks": own tasks for members, everything for the supervisor. */
export function scopeTasks(tasks: Task[], user: User | undefined, mode: 'mine' | 'team'): Task[] {
  if (mode === 'team' || isSupervisor(user)) return tasks;
  return tasks.filter((t) => t.assignee === user);
}

export function uniqueValues(tasks: Task[], pick: (t: Task) => string | string[] | number | undefined): (string | number)[] {
  const set = new Set<string | number>();
  for (const t of tasks) {
    const v = pick(t);
    if (Array.isArray(v)) v.forEach((x) => set.add(x));
    else if (v !== undefined && v !== '') set.add(v);
  }
  return [...set].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))));
}
