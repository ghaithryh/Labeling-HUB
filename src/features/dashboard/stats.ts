import { average, completedOn, round1, turnaround } from '@/domain/metrics';
import { deriveStage } from '@/domain/stage';
import { totalDeliverables } from '@/domain/overdue';
import { MONTH_ABBR } from '@/domain/dates';
import type { Task } from '@/domain/types';
import { PLAN_YEAR } from '@/data/columns';

export interface MonthKey {
  key: string; // YYYY-MM
  label: string;
}

/** Jul–Dec of the plan year, plus any other month that has data. */
export function monthsFor(dates: (string | undefined)[], year = PLAN_YEAR): MonthKey[] {
  const set = new Set<string>();
  for (let m = 7; m <= 12; m++) set.add(`${year}-${String(m).padStart(2, '0')}`);
  for (const d of dates) if (d && d.startsWith(String(year))) set.add(d.slice(0, 7));
  return [...set].sort().map((key) => ({ key, label: MONTH_ABBR[Number(key.slice(5, 7)) - 1] }));
}

export function turnaroundTrend(tasks: Task[], working: boolean) {
  const months = monthsFor(tasks.flatMap((t) => [t.m.mockupReceived?.date, t.m.srReceived?.date, t.m.pvReceived?.date]));
  return months.map(({ key, label }) => {
    const pick = (kind: 'design' | 'sr' | 'pv', end?: (t: Task) => string | undefined) =>
      round1(average(tasks.filter((t) => end?.(t)?.startsWith(key)).map((t) => turnaround(t, kind, working))));
    return {
      month: label,
      Design: pick('design', (t) => t.m.mockupReceived?.date),
      SR: pick('sr', (t) => t.m.srReceived?.date),
      PV: pick('pv', (t) => t.m.pvReceived?.date),
    };
  });
}

export function throughput(tasks: Task[]) {
  const done = tasks.filter((t) => deriveStage(t).stage === 'Completed');
  const months = monthsFor(done.map((t) => completedOn(t)));
  return months.map(({ key, label }) => {
    const inMonth = done.filter((t) => completedOn(t)?.startsWith(key));
    return { month: label, Tasks: inMonth.length, Deliverables: inMonth.reduce((s, t) => s + totalDeliverables(t), 0) };
  });
}

export function avgTurnarounds(tasks: Task[], working: boolean) {
  return {
    design: round1(average(tasks.map((t) => turnaround(t, 'design', working)))),
    sr: round1(average(tasks.map((t) => turnaround(t, 'sr', working)))),
    pv: round1(average(tasks.map((t) => turnaround(t, 'pv', working)))),
    upload: round1(average(tasks.map((t) => turnaround(t, 'upload', working)))),
    total: round1(average(tasks.map((t) => turnaround(t, 'total', working)))),
  };
}
