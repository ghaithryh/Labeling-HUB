import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { useApp } from '@/store';
import { useDerivedMap, useTaskList } from '@/store/derived';
import { navigate } from '@/app/router';
import { addDays, formatDate, startOfWeek } from '@/domain/dates';
import { completedOn } from '@/domain/metrics';
import { totalDeliverables } from '@/domain/overdue';
import { MEMBERS, type Task } from '@/domain/types';
import { Button, Card } from '@/components/ui/primitives';
import { Avatar } from '@/components/Avatar';
import { Wordmark } from '@/components/task-bits';

function localDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Print/PDF-friendly weekly report: completed, newly assigned, overdue and bottlenecks per member. */
export default function WeeklyReport() {
  const tasks = useTaskList();
  const meta = useApp((s) => s.meta);
  const { map, today } = useDerivedMap();
  const [weekStart, setWeekStart] = useState(startOfWeek(today, 0));
  const weekEnd = addDays(weekStart, 6);
  const inWeek = (d?: string) => !!d && d >= weekStart && d <= weekEnd;

  const rows = useMemo(
    () =>
      MEMBERS.map((m) => {
        const mine = tasks.filter((t) => t.assignee === m);
        const completed = mine.filter((t) => map.get(t.appId)!.stage === 'Completed' && inWeek(completedOn(t)));
        const assigned = mine.filter((t) => inWeek(t.requestDate) || inWeek(localDate(t.createdAt && t.history.some((h) => h.field === 'created') ? t.createdAt : undefined)) || t.history.some((h) => h.field === 'assignee' && h.to === m && inWeek(localDate(h.at))));
        const overdue = mine.filter((t) => map.get(t.appId)!.overdue);
        const pending: Record<string, number> = { Design: 0, SR: 0, PV: 0, Labeling: 0, RA: 0 };
        for (const t of mine) {
          const d = map.get(t.appId)!;
          if (d.finished || !d.pendingWith) continue;
          if (d.pendingWith === 'SR & PV') {
            pending.SR++;
            pending.PV++;
          } else pending[d.pendingWith]++;
        }
        return { m, completed, assigned, overdue, pending, active: mine.filter((t) => map.get(t.appId)!.active).length };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, map, weekStart],
  );
  const tot = rows.reduce(
    (a, r) => ({ completed: a.completed + r.completed.length, assigned: a.assigned + r.assigned.length, overdue: a.overdue + r.overdue.length, docs: a.docs + r.completed.reduce((s, t) => s + totalDeliverables(t), 0) }),
    { completed: 0, assigned: 0, overdue: 0, docs: 0 },
  );
  const list = (ts: Task[]) => (ts.length ? ts.map((t) => `${t.productName} (${t.countries.join(', ')})`).join('; ') : '—');

  return (
    <div className="mx-auto max-w-[1100px] px-3 pb-10 pt-4 sm:px-6 sm:pt-6 print:max-w-none print:p-0">
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => navigate('dashboard')}>
          <ArrowLeft className="h-4 w-4" /> Dashboard
        </Button>
        <div className="flex-1" />
        <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button variant="outline" size="icon" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button variant="primary" size="sm" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print / Save as PDF
        </Button>
      </div>
      <Card className="p-5 sm:p-8 print:border-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <Wordmark />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">Weekly labeling report</h2>
            <p className="text-sm text-fg-muted">
              {formatDate(weekStart)} – {formatDate(weekEnd)} · {meta.sheetName || 'Labeling plan'}
            </p>
          </div>
          <div className="grid grid-cols-4 gap-4 text-center">
            {(
              [
                ['Completed', tot.completed],
                ['Deliverables', tot.docs],
                ['New / assigned', tot.assigned],
                ['Overdue now', tot.overdue],
              ] as const
            ).map(([l, v]) => (
              <div key={l}>
                <div className="tnum text-2xl font-semibold">{v}</div>
                <div className="text-[11px] font-medium text-fg-muted">{l}</div>
              </div>
            ))}
          </div>
        </header>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-fg-muted">
                <th className="py-2 pr-3 font-semibold">Member</th>
                <th className="py-2 pr-3 text-right font-semibold">Completed</th>
                <th className="py-2 pr-3 text-right font-semibold">New</th>
                <th className="py-2 pr-3 text-right font-semibold">Active</th>
                <th className="py-2 pr-3 text-right font-semibold">Overdue</th>
                <th className="py-2 font-semibold">Waiting on (Design / SR / PV / RA / us)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.m} className="print-avoid border-t border-line align-top">
                  <td className="py-2.5 pr-3">
                    <span className="flex items-center gap-2 font-semibold">
                      <Avatar name={r.m} size="xs" /> {r.m}
                    </span>
                  </td>
                  <td className="tnum py-2.5 pr-3 text-right font-semibold">{r.completed.length}</td>
                  <td className="tnum py-2.5 pr-3 text-right">{r.assigned.length}</td>
                  <td className="tnum py-2.5 pr-3 text-right">{r.active}</td>
                  <td className="tnum py-2.5 pr-3 text-right font-semibold text-danger">{r.overdue.length || ''}</td>
                  <td className="tnum py-2.5 text-fg-muted">
                    {r.pending.Design} / {r.pending.SR} / {r.pending.PV} / {r.pending.RA} / {r.pending.Labeling}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section className="mt-6 space-y-4">
          {rows.map((r) => (
            <div key={r.m} className="print-avoid rounded-xl border border-line p-3">
              <h3 className="text-sm font-semibold">{r.m}</h3>
              <p className="mt-1 text-xs text-fg-muted">
                <strong className="text-fg">Completed:</strong> {list(r.completed)}
              </p>
              <p className="mt-1 text-xs text-fg-muted">
                <strong className="text-fg">Overdue:</strong> {list(r.overdue)}
              </p>
            </div>
          ))}
        </section>
        <footer className="mt-6 border-t border-line pt-3 text-[11px] text-fg-subtle">Generated by Labeling Hub on {formatDate(today)} · data from this device only</footer>
      </Card>
    </div>
  );
}
