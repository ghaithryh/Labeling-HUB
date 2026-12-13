import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarArrowDown, ChevronLeft, ChevronRight, Flag, CheckCircle2, Milestone } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp, usePrefs } from '@/store';
import { useDerivedMap, useTaskList, type Derived } from '@/store/derived';
import { useBreakpoint } from '@/lib/useMedia';
import { openTask } from '@/app/router';
import { addDays, addMonths, formatDate, parseISO, startOfMonth, startOfWeek, weekday, MONTH_ABBR } from '@/domain/dates';
import { STAGE_TONE } from '@/domain/stage';
import { isSupervisor } from '@/domain/permissions';
import { MILESTONES, MILESTONE_SHORT, MONTH_NAMES, type Task } from '@/domain/types';
import { Button, Segmented, toneDot, Switch, TONE_CLASSES } from '@/components/ui/primitives';
import { Avatar } from '@/components/Avatar';
import { saveFile } from '@/lib/share';
import { toast } from '@/components/ui/toast';
import { buildICS } from './ics';

type Kind = 'deadline' | 'milestone' | 'completion';
interface Ev {
  date: string;
  kind: Kind;
  task: Task;
  d: Derived;
  label: string;
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function EventChip({ ev, compact }: { ev: Ev; compact?: boolean }) {
  const tone = STAGE_TONE[ev.d.stage];
  return (
    <button
      onClick={() => openTask(ev.task.appId)}
      title={`${ev.label}: ${ev.task.productName}`}
      className={cn(
        'flex w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[11px] font-medium transition-colors hover:brightness-95',
        ev.kind === 'deadline' ? TONE_CLASSES[tone] : 'bg-surface-2 text-fg-muted',
        ev.kind === 'deadline' && ev.d.overdue && 'ring-2 ring-danger ring-inset',
        ev.kind === 'deadline' && ev.d.planningRisk && 'outline-dashed outline-1 -outline-offset-1 outline-st-orange',
      )}
    >
      {ev.kind === 'deadline' ? (
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', toneDot(tone))} />
      ) : ev.kind === 'completion' ? (
        <CheckCircle2 className="h-3 w-3 shrink-0 text-success" />
      ) : (
        <Milestone className="h-3 w-3 shrink-0" />
      )}
      <span className="truncate">{compact ? ev.task.productName.split(' ')[0] : ev.task.productName}</span>
    </button>
  );
}

// Make sure Tailwind keeps the dynamic tone classes used above
export const _toneSafelist = 'bg-st-green-bg text-st-green-fg bg-st-pink-bg text-st-pink-fg bg-st-orange-bg text-st-orange-fg bg-st-blue-bg text-st-blue-fg bg-st-yellow-bg text-st-yellow-fg bg-st-violet-bg text-st-violet-fg bg-st-slate-bg text-st-slate-fg bg-st-coral-bg text-st-coral-fg';

export function CalendarView() {
  const user = useApp((s) => s.user)!;
  const setPrefs = useApp((s) => s.setPrefs);
  const prefs = usePrefs();
  const all = useTaskList();
  const { map, today } = useDerivedMap();
  const bp = useBreakpoint();
  const sup = isSupervisor(user);
  const [scope, setScope] = useState<'mine' | 'team'>(sup ? 'team' : 'mine');
  const [month, setMonth] = useState(startOfMonth(today));
  // Agenda list by default on phones; month grid by default on larger screens.
  const [phoneMode, setPhoneMode] = useState<'agenda' | 'month'>('agenda');
  const viewMode = bp === 'phone' ? phoneMode : prefs.calendarMode;
  const layers = prefs.calendarLayers;
  const setLayers = (p: Partial<typeof layers>) => setPrefs(user, (x) => ({ ...x, calendarLayers: { ...x.calendarLayers, ...p } }));
  const tasks = useMemo(() => (scope === 'mine' ? all.filter((t) => t.assignee === user) : all), [all, scope, user]);

  const events = useMemo(() => {
    const out: Ev[] = [];
    for (const t of tasks) {
      const d = map.get(t.appId)!;
      if (t.deadline)
        out.push({
          date: t.deadline,
          kind: 'deadline',
          task: t,
          d,
          label: d.planned ? `Deadline · awaiting CMC${d.planningRisk ? ' (planning risk)' : ''}` : 'Deadline',
        });
      if (layers.completion && t.completionDate) out.push({ date: t.completionDate, kind: 'completion', task: t, d, label: 'Completed' });
      if (layers.milestones) for (const k of MILESTONES) if (t.m[k]?.date) out.push({ date: t.m[k]!.date!, kind: 'milestone', task: t, d, label: MILESTONE_SHORT[k] });
    }
    return out;
  }, [tasks, map, layers]);

  const byDate = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    for (const [, list] of m) list.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'deadline' ? -1 : 1));
    return m;
  }, [events]);

  const gridStart = startOfWeek(month, 0);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const { m: curMonth, y: curYear } = parseISO(month);

  const exportIcs = async () => {
    const mine = all.filter((t) => (sup ? true : t.assignee === user) && !map.get(t.appId)!.finished && t.deadline);
    const ics = buildICS(mine, sup ? 'Labeling team deadlines' : `${user} — labeling deadlines`);
    await saveFile(new Blob([ics], { type: 'text/calendar' }), `labeling-deadlines-${user.split(' ')[0].toLowerCase()}.ics`);
    toast.success(`Exported ${mine.length} deadlines`, { body: 'Open the .ics file to add them to Outlook.' });
  };

  // Agenda: from start of this month onward, grouped by date
  const agendaRef = useRef<HTMLDivElement>(null);
  const agenda = useMemo(() => {
    const from = addDays(today, -14);
    return [...byDate.entries()].filter(([d]) => d >= from).sort(([a], [b]) => a.localeCompare(b));
  }, [byDate, today]);
  useEffect(() => {
    if (viewMode === 'agenda') {
      // Scroll only the agenda list (scrollIntoView would also move the page and hide the toolbar).
      const c = agendaRef.current;
      const a = c?.querySelector<HTMLElement>('[data-today-anchor]');
      if (c && a) c.scrollTop += a.getBoundingClientRect().top - c.getBoundingClientRect().top - 12;
    }
  }, [viewMode]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-3 sm:px-5">
        {viewMode === 'month' && (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <h2 className="ml-2 min-w-[150px] text-lg font-semibold">
              {MONTH_NAMES[curMonth - 1]} {curYear}
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setMonth(startOfMonth(today))}>
              Today
            </Button>
          </div>
        )}
        <Segmented
          size="sm"
          ariaLabel="Calendar layout"
          value={viewMode}
          onChange={(v) => (bp === 'phone' ? setPhoneMode(v) : setPrefs(user, (p) => ({ ...p, calendarMode: v })))}
          options={[
            { value: 'month', label: 'Month' },
            { value: 'agenda', label: 'Agenda' },
          ]}
        />
        {!sup && (
          <Segmented
            size="sm"
            ariaLabel="Whose tasks"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'mine', label: 'Mine' },
              { value: 'team', label: 'Team' },
            ]}
          />
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-fg-muted" aria-label="Calendar layers">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3">
            <Flag className="h-3.5 w-3.5" /> Deadlines
          </span>
          <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-line py-1 pl-3 pr-1.5">
            Milestones <Switch checked={layers.milestones} onChange={(v) => setLayers({ milestones: v })} label="Show milestones" />
          </label>
          <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-line py-1 pl-3 pr-1.5">
            Completed <Switch checked={layers.completion} onChange={(v) => setLayers({ completion: v })} label="Show completion dates" />
          </label>
        </div>
        <div className="flex-1" />
        <Button variant="outline" size="sm" onClick={exportIcs}>
          <CalendarArrowDown className="h-4 w-4" /> Export .ics
        </Button>
      </div>

      {viewMode === 'month' ? (
        <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
          <div className="grid min-w-[700px] grid-cols-7 overflow-hidden rounded-2xl border border-line bg-line">
            {DAY.map((d, i) => (
              <div key={d} className={cn('bg-surface-2 px-2 py-2 text-xs font-semibold text-fg-muted', (i === 5 || i === 6) && 'text-fg-subtle')}>
                {d}
              </div>
            ))}
            {days.map((date) => {
              const inMonth = parseISO(date).m === curMonth;
              const evs = byDate.get(date) ?? [];
              const isToday = date === today;
              const weekend = weekday(date) === 5 || weekday(date) === 6;
              return (
                <div key={date} className={cn('min-h-[118px] bg-surface p-1.5', !inMonth && 'bg-surface-2/60', weekend && inMonth && 'bg-surface-2/30')}>
                  <div className="mb-1 flex items-center justify-between px-0.5">
                    <span className={cn('tnum grid h-6 min-w-6 place-items-center rounded-full text-xs font-semibold', isToday ? 'bg-brand-600 px-1 text-white' : inMonth ? 'text-fg' : 'text-fg-subtle')}>
                      {parseISO(date).d === 1 ? `${MONTH_ABBR[parseISO(date).m - 1]} 1` : parseISO(date).d}
                    </span>
                    {evs.length > 3 && <span className="text-[10px] text-fg-subtle">{evs.length}</span>}
                  </div>
                  <div className="space-y-0.5">
                    {evs.slice(0, 3).map((ev, i) => (
                      <EventChip key={i} ev={ev} />
                    ))}
                    {evs.length > 3 && <DayMore date={date} evs={evs} />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div ref={agendaRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5">
          {agenda.length === 0 && <p className="py-10 text-center text-sm text-fg-muted">No upcoming dates.</p>}
          {agenda.map(([date, evs], idx) => {
            const anchor = date >= today && (idx === 0 || agenda[idx - 1][0] < today);
            return (
              <section key={date} className="mb-3" {...(anchor ? { 'data-today-anchor': true } : {})}>
                <h3 className={cn('sticky top-0 z-[1] flex items-center gap-2 bg-bg/95 py-1.5 text-xs font-semibold uppercase tracking-wide backdrop-blur', date === today ? 'text-brand-700 dark:text-brand-300' : date < today ? 'text-fg-subtle' : 'text-fg-muted')}>
                  {DAY[weekday(date)]} · {formatDate(date)} {date === today && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] text-white">Today</span>}
                </h3>
                <ul className="space-y-1.5">
                  {evs.map((ev, i) => (
                    <li key={i}>
                      <button onClick={() => openTask(ev.task.appId)} className={cn('tap flex min-h-[52px] w-full items-center gap-3 rounded-xl border bg-surface px-3 py-2 text-left shadow-soft', ev.kind === 'deadline' && ev.d.overdue ? 'border-danger/50' : 'border-line')}>
                        <span className={cn('h-8 w-1 shrink-0 rounded-full', ev.kind === 'deadline' ? toneDot(STAGE_TONE[ev.d.stage]) : 'bg-line-strong')} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-fg">{ev.task.productName}</span>
                          <span className="block truncate text-xs text-fg-muted">
                            {ev.label} · {ev.task.countries.join(', ')} · {ev.d.stage}
                          </span>
                        </span>
                        {scope === 'team' && <Avatar name={ev.task.assignee} size="sm" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DayMore({ date, evs }: { date: string; evs: Ev[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button className="w-full rounded-md px-1.5 text-left text-[11px] font-semibold text-brand-700 hover:bg-surface-2 dark:text-brand-300" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        +{evs.length - 3} more
      </button>
      {open && (
        <div className="absolute left-0 top-5 z-20 w-56 space-y-0.5 rounded-xl border border-line bg-surface p-2 shadow-pop">
          <p className="mb-1 text-[11px] font-semibold text-fg-muted">{formatDate(date)}</p>
          {evs.map((ev, i) => (
            <EventChip key={i} ev={ev} />
          ))}
        </div>
      )}
    </div>
  );
}
