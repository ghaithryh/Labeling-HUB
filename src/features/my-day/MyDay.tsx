import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { AlarmClock, CalendarClock, CheckCircle2, Clock4, FileStack, Hourglass, Layers, MessageSquareShare, PackageOpen, PartyPopper, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp } from '@/store';
import { useDerivedMap, useTaskList } from '@/store/derived';
import { useUI } from '@/store/ui';
import { navigate, openTask } from '@/app/router';
import { addDays, diffWorkingDays, formatDate, parseISO, startOfWeek, weekday } from '@/domain/dates';
import { lastMilestoneDate } from '@/domain/overdue';
import { completedOn } from '@/domain/metrics';
import { canEditTask, isSupervisor } from '@/domain/permissions';
import type { Task } from '@/domain/types';
import { Avatar } from '@/components/Avatar';
import { Card, CardHeader, EmptyState, Stat } from '@/components/ui/primitives';
import { CountryChips, DeadlineChip, StagePill } from '@/components/task-bits';
import { Tooltip } from '@/components/ui/overlays';
import { toast } from '@/components/ui/toast';
import { copyText } from '@/lib/share';
import { actions, followUpMessage } from '../product/taskActions';
import { CurrentlyWorking } from './CurrentlyWorking';
import { flattenDeliverables, WORKING_STATUSES } from '@/domain/deliverables';
import { reviewQueue, reviewsDone } from '@/domain/review';
import { SUPERVISOR } from '@/domain/types';
import { ClipboardCheck } from 'lucide-react';
import { ReviewQueue } from './ReviewQueue';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function MyDay() {
  const user = useApp((s) => s.user)!;
  const settings = useApp((s) => s.settings);
  const presentation = useApp((s) => s.presentation);
  const all = useTaskList();
  const { map, today } = useDerivedMap();
  const sup = isSupervisor(user);
  const first = user.split(' ')[0];
  const mine = useMemo(() => (sup ? all : all.filter((t) => t.assignee === user)), [all, user, sup]);

  const k = useMemo(() => {
    const { y, m } = parseISO(today);
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    let active = 0,
      overdue = 0,
      dueWeek = 0,
      waiting = 0,
      doneMonth = 0,
      docs = 0,
      planned = 0,
      atRisk = 0;
    for (const t of mine) {
      const d = map.get(t.appId)!;
      if (d.active) {
        active++;
        docs += d.deliverables;
      }
      if (d.planned) planned++;
      if (d.planningRisk) atRisk++;
      if (d.overdue) overdue++;
      if (d.dueSoon) dueWeek++;
      if (d.active && (d.pendingWith === 'Design' || d.pendingWith === 'SR' || d.pendingWith === 'PV' || d.pendingWith === 'SR & PV')) waiting++;
      if (d.stage === 'Completed' && completedOn(t)?.startsWith(ym)) doneMonth++;
    }
        // Deliverables explicitly in progress (any task, counted per deliverable, never per task).
    const workingDl = flattenDeliverables(all).filter((r) => !r.d.implied && WORKING_STATUSES.includes(r.d.status) && (sup || r.d.assignee === user)).length;
    return { active, overdue, dueWeek, waiting, doneMonth, docs, planned, atRisk, workingDl };
  }, [mine, map, today, all, sup, user]);

  // The supervisor is the second reviewer: her queue is the team's work sent to SR.
  const review = useMemo(() => (sup ? reviewQueue(all, today) : []), [sup, all, today]);
  const reviewedWeek = useMemo(() => (sup ? reviewsDone(all, startOfWeek(today, 0), today) : 0), [sup, all, today]);

  const needsAction = useMemo(
    () =>
      mine
        .filter((t) => {
          const d = map.get(t.appId)!;
          return d.active && d.pendingWith === 'Labeling';
        })
        .sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999')),
    [mine, map],
  );

  const waitingGroups = useMemo(() => {
    const g: Record<'Design' | 'SR' | 'PV', { t: Task; days: number; since?: string }[]> = { Design: [], SR: [], PV: [] };
    for (const t of mine) {
      const d = map.get(t.appId)!;
      if (!d.active || !d.pendingWith) continue;
      const since = lastMilestoneDate(t);
      const days = since ? diffWorkingDays(since, today) : 0;
      if (d.pendingWith === 'Design') g.Design.push({ t, days, since });
      if (d.pendingWith === 'SR' || d.pendingWith === 'SR & PV') g.SR.push({ t, days, since: t.m.srSent?.date ?? since });
      if (d.pendingWith === 'PV' || d.pendingWith === 'SR & PV') g.PV.push({ t, days, since: t.m.pvSent?.date ?? since });
    }
    for (const k of Object.keys(g) as (keyof typeof g)[]) g[k].sort((a, b) => b.days - a.days);
    return g;
  }, [mine, map, today]);

  const week = useMemo(() => {
    const start = startOfWeek(today, 0);
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i);
      const tasks = mine.filter((t) => t.deadline === date && !map.get(t.appId)!.finished);
      return { date, tasks };
    });
  }, [mine, map, today]);

  const reviewKpis = [
    {
      label: 'Waiting for your review',
      value: review.length,
      hint: review.length ? `oldest ${review[0].days} working days` : 'all reviewed',
      icon: <ClipboardCheck className="h-4 w-4" />,
      tone: 'brand' as const,
      go: () => document.querySelector('[data-testid="review-queue"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
    { label: 'Reviewed this week', value: reviewedWeek, icon: <CheckCircle2 className="h-4 w-4" />, tone: 'success' as const, go: () => undefined },
  ];
  const baseKpis = [
    { label: 'Active', value: k.active, icon: <Layers className="h-4 w-4" />, go: () => navigate('tasks', { query: { view: 'active' } }), tone: 'brand' as const },
    { label: 'Overdue', value: k.overdue, icon: <AlarmClock className="h-4 w-4" />, go: () => navigate('tasks', { query: { view: 'overdue' } }), tone: 'danger' as const },
    { label: `Due in ${settings.dueSoonDays} days`, value: k.dueWeek, icon: <CalendarClock className="h-4 w-4" />, go: () => navigate('tasks', { query: { flag: 'dueSoon' } }) },
    { label: 'Waiting on others', value: k.waiting, icon: <Hourglass className="h-4 w-4" />, go: () => navigate('tasks', { query: { flag: 'waiting' } }) },
    { label: 'Completed this month', value: k.doneMonth, icon: <CheckCircle2 className="h-4 w-4" />, go: () => navigate('tasks', { query: { view: 'completed' } }), tone: 'success' as const },
    {
      label: 'Awaiting CMC',
      value: k.planned,
      hint: k.atRisk ? `${k.atRisk} with planning risk` : 'planned, not active',
      icon: <PackageOpen className="h-4 w-4" />,
      go: () => navigate('tasks', { query: { view: 'planned' } }),
    },
    {
      label: 'Deliverables in progress',
      value: k.workingDl,
      hint: `${k.docs} docs on active tasks`,
      icon: <FileStack className="h-4 w-4" />,
      go: () => document.querySelector('[data-testid="currently-working"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
  ];
  // Supervisor: review numbers first; "waiting on others" and "completed this month" live on the Dashboard.
  const kpis = sup ? [...reviewKpis, ...baseKpis.filter((x) => x.label !== 'Waiting on others' && x.label !== 'Completed this month')] : baseKpis;

  return (
    <div className="mx-auto max-w-[1600px] px-3 pb-8 pt-4 sm:px-6 sm:pt-6">
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-fg-muted">{formatDate(today)} · {DAY[weekday(today)]}</p>
          <h2 className="mt-0.5 text-2xl font-semibold tracking-tight sm:text-[28px]">
            {greeting()}, {first} <span className="inline-block origin-bottom-right motion-safe:animate-[pullHint_1.6s_ease-in-out_1]">👋</span>
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            {sup
              ? review.length
                ? `${review.length} item${review.length === 1 ? '' : 's'} waiting for your review`
                : 'Nothing is waiting for your review'
              : needsAction.length
                ? `${needsAction.length} task${needsAction.length === 1 ? '' : 's'} need${needsAction.length === 1 ? 's' : ''} your action`
                : 'Nothing needs your action right now'}
            {k.overdue ? ` · ${k.overdue} overdue` : ''}
            {sup ? ' · team-wide view' : ''}
          </p>
        </div>
      </motion.div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4 xl:grid-cols-7" data-tour="kpis">
        {kpis.map((x, i) => (
          <motion.div key={x.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
            <Stat label={x.label} value={x.value} hint={'hint' in x ? x.hint : undefined} icon={x.icon} tone={'tone' in x ? x.tone : undefined} onClick={x.go} className="h-full" />
          </motion.div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {sup ? (
          <ReviewQueue items={review} map={map} first={first} />
        ) : (
        <Card data-tour="needs-action">
          <CardHeader title="Needs your action" subtitle="Pending with Labeling · sorted by deadline" icon={<Zap className="h-4 w-4 text-brand-500" />} />
          <div className="p-2 sm:p-3">
            {needsAction.length === 0 ? (
              <EmptyState icon={<PartyPopper className="h-5 w-5" />} title={`All caught up, ${first}!`} body="Nothing is waiting on you. Time for a coffee." />
            ) : (
              <ul className="divide-y divide-line">
                {needsAction.slice(0, 12).map((t) => {
                  const d = map.get(t.appId)!;
                  const editable = canEditTask(user, t) && !presentation;
                  return (
                    <li key={t.appId} className="flex flex-col gap-2 rounded-xl px-2 py-2.5 hover:bg-surface-2/60 sm:flex-row sm:items-center">
                      <button className="min-w-0 flex-1 text-left" onClick={() => openTask(t.appId)}>
                        <div className="flex items-center gap-2">
                          {sup && <Avatar name={t.assignee} size="xs" />}
                          <span className="truncate text-sm font-semibold text-fg">{t.productName}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <CountryChips countries={t.countries} max={2} />
                          <StagePill stage={d.stage} />
                          <DeadlineChip deadline={t.deadline} d={d} />
                        </div>
                      </button>
                      {d.next && editable && (
                        <button
                          onClick={() => actions.today(t, d.next!.steps)}
                          className="tap inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-sm font-semibold text-white shadow-soft hover:bg-brand-700 sm:h-9"
                        >
                          <Zap className="h-4 w-4" /> {d.next.label}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {needsAction.length > 12 && (
              <button className="w-full rounded-xl py-2 text-sm font-medium text-brand-700 hover:bg-surface-2 dark:text-brand-300" onClick={() => navigate('tasks', { query: { flag: 'action' } })}>
                Show all {needsAction.length}
              </button>
            )}
          </div>
        </Card>
        )}

        <Card>
          <CardHeader title="Waiting on others" subtitle={`Follow up after ${settings.followUpDays} working days`} icon={<Clock4 className="h-4 w-4 text-st-pink" />} />
          <div className="space-y-3 p-3 sm:p-4">
            {(sup ? (['Design', 'PV'] as const) : (['Design', 'SR', 'PV'] as const)).map((party) => {
              const items = waitingGroups[party];
              return (
                <div key={party}>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-fg-muted">
                    <span>{party === 'Design' ? 'Design' : party === 'SR' ? `Second review (SR) · ${SUPERVISOR.split(' ')[0]}` : 'PV'}</span>
                    <span className="tnum rounded-full bg-surface-2 px-1.5">{items.length}</span>
                  </div>
                  {items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-fg-subtle">Nothing waiting</p>
                  ) : (
                    <ul className="space-y-1">
                      {items.slice(0, 5).map(({ t, days, since }) => (
                        <li key={t.appId + party} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-2/60">
                          <button className="min-w-0 flex-1 text-left" onClick={() => openTask(t.appId)}>
                            <span className="block truncate text-sm font-medium text-fg">{t.productName}</span>
                            <span className="block truncate text-xs text-fg-muted">
                              {t.countries.join(', ')} · since {since ? formatDate(since, { year: false }) : '—'}
                            </span>
                          </button>
                          <span className={cn('tnum shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold', days > settings.followUpDays ? 'bg-st-orange-bg text-st-orange-fg' : 'bg-surface-2 text-fg-muted')}>{days}wd</span>
                          {days > settings.followUpDays && (
                            <Tooltip content="Copy a ready follow-up message">
                              <button
                                onClick={async () => {
                                  await copyText(followUpMessage(t, party, since));
                                  toast.success('Follow-up copied', { body: 'Paste it into Outlook or Teams.' });
                                }}
                                className="tap inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-line px-2 text-xs font-semibold text-fg hover:bg-surface-2"
                              >
                                <MessageSquareShare className="h-3.5 w-3.5" /> Follow up
                              </button>
                            </Tooltip>
                          )}
                        </li>
                      ))}
                      {items.length > 5 && <li className="px-2 text-xs text-fg-subtle">+{items.length - 5} more</li>}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <CurrentlyWorking tasks={all} user={user} map={map} />

      <Card className="mt-4">
        <CardHeader title="This week" subtitle="Deadlines Sunday → Saturday" icon={<CalendarClock className="h-4 w-4 text-fg-muted" />} action={<button className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-300" onClick={() => navigate('calendar')}>Open calendar</button>} />
        <div className="relative -mx-1 flex snap-x gap-2 overflow-x-auto p-3 scrollbar-none sm:grid sm:grid-cols-7 sm:p-4">
          {week.map(({ date, tasks }) => {
            const isToday = date === today;
            const weekend = weekday(date) === 5 || weekday(date) === 6;
            return (
              <div key={date} className={cn('min-h-[110px] w-[42%] shrink-0 snap-start rounded-xl border p-2 sm:w-auto', isToday ? 'border-brand-400 bg-brand-500/[0.05]' : 'border-line', weekend && !isToday && 'bg-surface-2/50')}>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className={cn('text-xs font-semibold', isToday ? 'text-brand-700 dark:text-brand-300' : 'text-fg-muted')}>{DAY[weekday(date)]}</span>
                  <span className={cn('tnum text-sm font-semibold', isToday && 'grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-white')}>{parseISO(date).d}</span>
                </div>
                <div className="space-y-1">
                  {tasks.slice(0, 3).map((t) => (
                    <button key={t.appId} onClick={() => openTask(t.appId)} title={map.get(t.appId)!.planned ? 'Awaiting CMC (planned)' : undefined} className={cn('block w-full truncate rounded-md px-1.5 py-1 text-left text-[11px] font-medium', map.get(t.appId)!.overdue ? 'bg-danger-bg text-danger-fg' : map.get(t.appId)!.planned ? 'border border-dashed border-line-strong text-fg-muted' : 'bg-surface-2 text-fg hover:bg-surface-3')}>
                      {t.productName}
                      {map.get(t.appId)!.planned && <span className="sr-only"> (awaiting CMC)</span>}
                    </button>
                  ))}
                  {tasks.length > 3 && <span className="block px-1 text-[11px] text-fg-subtle">+{tasks.length - 3}</span>}
                  {tasks.length === 0 && <span className="block px-1 text-[11px] text-fg-subtle">—</span>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      {mine.length === 0 && (
        <p className="mt-6 text-center text-sm text-fg-muted">
          No tasks are assigned to {first} in this plan.{' '}
          <button className="font-semibold text-brand-700 underline dark:text-brand-300" onClick={() => useUI.getState().set({ paletteOpen: true })}>
            Search the team plan
          </button>
        </p>
      )}
    </div>
  );
}
