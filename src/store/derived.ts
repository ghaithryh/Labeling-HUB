// Memoised derived values for every task (stage, overdue, waiting…), recomputed when tasks,
// settings or the local date change. Components read from here so counts match everywhere.
import { useEffect, useMemo, useState } from 'react';
import { todayISO } from '@/domain/dates';
import { daysUntilDeadline, daysWaiting, isDueSoon, isOverdue, isStale, totalDeliverables } from '@/domain/overdue';
import { deriveStage, isFinished, nextAction, type NextAction } from '@/domain/stage';
import type { ISODate, PendingWith, Stage, Task } from '@/domain/types';
import { useApp } from './index';

export interface Derived {
  stage: Stage;
  pendingWith: PendingWith | null;
  finished: boolean;
  active: boolean;
  overdue: boolean;
  dueSoon: boolean;
  daysLeft: number | null;
  waiting: number | null;
  stale: boolean;
  deliverables: number;
  next: NextAction | null;
}

export function computeDerived(
  t: Task,
  today: ISODate,
  opts: { workingDays: boolean; staleDays: number; dueSoonDays: number },
): Derived {
  const { stage, pendingWith } = deriveStage(t);
  const finished = isFinished(stage);
  return {
    stage,
    pendingWith,
    finished,
    active: !finished,
    overdue: isOverdue(t, today),
    dueSoon: isDueSoon(t, today, opts.dueSoonDays),
    daysLeft: daysUntilDeadline(t, today),
    waiting: daysWaiting(t, today, opts.workingDays),
    stale: isStale(t, today, opts.staleDays),
    deliverables: totalDeliverables(t),
    next: finished ? null : nextAction(t),
  };
}

/** Local date that updates itself after midnight. */
export function useToday(): ISODate {
  const [today, setToday] = useState(todayISO());
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = todayISO();
      setToday((prev) => (prev === t ? prev : t));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return today;
}

export function useDerivedMap(): { map: Map<string, Derived>; today: ISODate } {
  const tasks = useApp((s) => s.tasks);
  const settings = useApp((s) => s.settings);
  const today = useToday();
  const map = useMemo(() => {
    const m = new Map<string, Derived>();
    const opts = { workingDays: settings.workingDays, staleDays: settings.staleDays, dueSoonDays: settings.dueSoonDays };
    for (const t of Object.values(tasks)) m.set(t.appId, computeDerived(t, today, opts));
    return m;
  }, [tasks, today, settings.workingDays, settings.staleDays, settings.dueSoonDays]);
  return { map, today };
}

export function useTaskList(): Task[] {
  const tasks = useApp((s) => s.tasks);
  const order = useApp((s) => s.order);
  return useMemo(() => {
    const seen = new Set<string>();
    const out: Task[] = [];
    for (const id of order) {
      const t = tasks[id];
      if (t && !seen.has(id)) {
        out.push(t);
        seen.add(id);
      }
    }
    for (const t of Object.values(tasks)) if (!seen.has(t.appId)) out.push(t);
    return out;
  }, [tasks, order]);
}
