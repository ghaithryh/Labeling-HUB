// Turnaround metrics and aggregate helpers for dashboards.
import { diffDays, diffWorkingDays } from './dates';
import { daysWaiting, isOverdue, totalDeliverables } from './overdue';
import { lifecycleOfStage } from './lifecycle';
import { deriveStage, isFinished } from './stage';
import type { ISODate, Member, PendingWith, Task } from './types';
import { MEMBERS } from './types';

export type TurnaroundKind = 'design' | 'sr' | 'pv' | 'upload' | 'total';
export const TURNAROUND_LABELS: Record<TurnaroundKind, string> = {
  design: 'Design',
  sr: 'SR',
  pv: 'PV',
  upload: 'Upload',
  total: 'Total',
};

function span(a: ISODate | undefined, b: ISODate | undefined, working: boolean): number | null {
  if (!a || !b) return null;
  const n = working ? diffWorkingDays(a, b) : diffDays(a, b);
  return n < 0 ? null : n;
}

export function turnaround(task: Pick<Task, 'm' | 'requestDate' | 'completionDate'>, kind: TurnaroundKind, working = false): number | null {
  const m = task.m;
  switch (kind) {
    case 'design':
      return span(m.designRequested?.date, m.mockupReceived?.date, working);
    case 'sr':
      return span(m.srSent?.date, m.srReceived?.date, working);
    case 'pv':
      return span(m.pvSent?.date, m.pvReceived?.date, working);
    case 'upload':
      return span(m.uploadRequested?.date, m.uploaded?.date, working);
    case 'total': {
      const viaMilestones = span(m.cmcReceived?.date, m.uploaded?.date, working);
      return viaMilestones ?? span(task.requestDate, task.completionDate, working);
    }
  }
}

export function average(nums: (number | null | undefined)[]): number | null {
  const v = nums.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (!v.length) return null;
  return v.reduce((a, b) => a + b, 0) / v.length;
}

export function round1(n: number | null): number | null {
  return n == null ? null : Math.round(n * 10) / 10;
}

/** The date a task counts as completed (for throughput). */
export function completedOn(task: Pick<Task, 'completionDate' | 'm'>): ISODate | undefined {
  return task.completionDate ?? task.m.uploaded?.date;
}

export interface MemberLoad {
  member: Member;
  completed: number;
  active: number;
  overdue: number;
  activeDeliverables: number;
  /** Awaiting CMC: visible, but not workload. */
  planned: number;
  total: number;
}

export function memberWorkload(tasks: Task[], today: ISODate): MemberLoad[] {
  return MEMBERS.map((member) => {
    const mine = tasks.filter((t) => t.assignee === member);
    let completed = 0;
    let active = 0;
    let overdue = 0;
    let activeDeliverables = 0;
    let planned = 0;
    for (const t of mine) {
      const { stage } = deriveStage(t);
      const life = lifecycleOfStage(stage);
      if (stage === 'Completed') completed++;
      else if (life === 'planned') planned++;
      else if (life === 'active') {
        active++;
        activeDeliverables += totalDeliverables(t);
        if (isOverdue(t, today)) overdue++;
      }
    }
    return { member, completed, active, overdue, activeDeliverables, planned, total: mine.length };
  });
}

export const BOTTLENECK_PARTIES: Exclude<PendingWith, 'SR & PV'>[] = ['Design', 'SR', 'PV', 'Labeling', 'RA'];

export interface Bottleneck {
  party: Exclude<PendingWith, 'SR & PV'>;
  count: number;
  avgDays: number | null;
  overdue: number;
}

/**
 * Open tasks grouped by who they're pending with. "SR & PV" counts for both SR and PV.
 * "RA" holds the planned (awaiting CMC) tasks; they never count as labeling overdue.
 */
export function bottlenecks(tasks: Task[], today: ISODate, working = false): Bottleneck[] {
  const acc = new Map<string, { count: number; days: number[]; overdue: number }>();
  for (const p of BOTTLENECK_PARTIES) acc.set(p, { count: 0, days: [], overdue: 0 });
  for (const t of tasks) {
    const { pendingWith, stage } = deriveStage(t);
    if (!pendingWith || isFinished(stage)) continue;
    const parties = pendingWith === 'SR & PV' ? ['SR', 'PV'] : [pendingWith];
    const wait = daysWaiting(t, today, working);
    const od = isOverdue(t, today);
    for (const p of parties) {
      const a = acc.get(p)!;
      a.count++;
      if (wait != null) a.days.push(wait);
      if (od) a.overdue++;
    }
  }
  return BOTTLENECK_PARTIES.map((party) => {
    const a = acc.get(party)!;
    return { party, count: a.count, avgDays: round1(average(a.days)), overdue: a.overdue };
  });
}

export function workloadHint(loads: MemberLoad[]): string | null {
  const withWork = loads.filter((l) => l.active + l.completed > 0);
  if (withWork.length < 2) return null;
  const avg = withWork.reduce((s, l) => s + l.activeDeliverables, 0) / withWork.length;
  if (avg <= 0) return null;
  let min = withWork[0];
  let max = withWork[0];
  for (const l of withWork) {
    if (l.activeDeliverables < min.activeDeliverables) min = l;
    if (l.activeDeliverables > max.activeDeliverables) max = l;
  }
  const lowPct = Math.round(((avg - min.activeDeliverables) / avg) * 100);
  const highPct = Math.round(((max.activeDeliverables - avg) / avg) * 100);
  if (lowPct >= 20)
    return `${min.member} has ${lowPct}% fewer active deliverables than the team average (${Math.round(avg)}). Consider routing new tasks to ${min.member}.`;
  if (highPct >= 20) return `${max.member} carries ${highPct}% more active deliverables than the team average (${Math.round(avg)}).`;
  return 'Workload is well balanced across the team.';
}

export function countBy<T>(items: T[], key: (t: T) => string | string[] | undefined): { name: string; value: number }[] {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    const keys = Array.isArray(k) ? k : k ? [k] : ['—'];
    for (const kk of keys) m.set(kk, (m.get(kk) ?? 0) + 1);
  }
  return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}
