import { useEffect, useMemo, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { DeliverableSummary } from './DeliverableSummary';
import { AlarmClock, CheckCircle2, ClipboardCheck, Clock4, FileStack, Gauge, Layers, ListTodo, PackageOpen, Plus, Printer, Scale, Table2, Timer, TrendingUp, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp } from '@/store';
import { useDerivedMap, useTaskList } from '@/store/derived';
import { useUI } from '@/store/ui';
import { navigate, openTask } from '@/app/router';
import { bottlenecks, countBy, memberWorkload, workloadHint } from '@/domain/metrics';
import { Avatar } from '@/components/Avatar';
import { reviewQueue } from '@/domain/review';
import { Button, Card, CardHeader, Segmented, Stat } from '@/components/ui/primitives';
import { avgTurnarounds, throughput, turnaroundTrend } from './stats';
import { axisProps, ChartTooltip, Legend, useChartColors } from './chartKit';
import { useReducedMotion } from '@/lib/useMedia';

function Section({ id, children, className, active }: { id: string; children: React.ReactNode; className?: string; active?: boolean }) {
  return (
    <section data-section={id} className={cn('transition-shadow duration-500', active && 'rounded-2xl ring-2 ring-brand-400 ring-offset-2 ring-offset-bg', className)}>
      {children}
    </section>
  );
}

export default function Dashboard() {
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const presentation = useApp((s) => s.presentation);
  const setPresentation = useApp((s) => s.setPresentation);
  const tasks = useTaskList();
  const { map, today } = useDerivedMap();
  const review = useMemo(() => reviewQueue(tasks, today), [tasks, today]);
  const c = useChartColors();
  const working = settings.workingDays;
  const unit = working ? ' wd' : ' d';
  const [trendTable, setTrendTable] = useState(false);
  const reduce = useReducedMotion();

  const kpi = useMemo(() => {
    let active = 0,
      completed = 0,
      overdue = 0,
      docs = 0,
      planned = 0,
      atRisk = 0,
      finishedOther = 0;
    for (const t of tasks) {
      const d = map.get(t.appId)!;
      if (d.stage === 'Completed') completed++;
      else if (d.active) active++;
      else if (d.planned) planned++;
      else finishedOther++;
      // Deliverable workload counts only active tasks (awaiting CMC isn't workload yet).
      if (d.active) docs += d.deliverables;
      if (d.overdue) overdue++;
      if (d.planningRisk) atRisk++;
    }
    // Performance excludes tasks still awaiting CMC and parked tasks.
    const denom = tasks.length - finishedOther - planned;
    return { total: tasks.length, active, completed, overdue, docs, planned, atRisk, rate: denom ? Math.round((completed / denom) * 100) : 0 };
  }, [tasks, map]);

  const avg = useMemo(() => avgTurnarounds(tasks, working), [tasks, working]);
  const loads = useMemo(() => memberWorkload(tasks, today), [tasks, today]);
  const hint = useMemo(() => workloadHint(loads), [loads]);
  const bn = useMemo(() => bottlenecks(tasks, today, working), [tasks, today, working]);
  const trend = useMemo(() => turnaroundTrend(tasks, working), [tasks, working]);
  const thru = useMemo(() => throughput(tasks), [tasks]);
  const byCountry = useMemo(() => countBy(tasks, (t) => t.countries).slice(0, 10), [tasks]);
  const byDivision = useMemo(() => countBy(tasks, (t) => t.raDivision ?? 'Not set'), [tasks]);
  const byType = useMemo(() => countBy(tasks, (t) => t.submissionType || 'Not set').slice(0, 10), [tasks]);
  const overdueList = useMemo(
    () =>
      tasks
        .filter((t) => map.get(t.appId)!.overdue)
        .sort((a, b) => (map.get(a.appId)!.daysLeft ?? 0) - (map.get(b.appId)!.daysLeft ?? 0)),
    [tasks, map],
  );
  const workloadData = loads.map((l) => ({ name: l.member, Completed: l.completed, Active: l.active - l.overdue, Overdue: l.overdue }));
  const maxBn = Math.max(1, ...bn.map((b) => b.count));
  const external = bn.filter((b) => b.party !== 'Labeling').reduce((s, b) => s + b.count, 0);
  const internal = bn.find((b) => b.party === 'Labeling')?.count ?? 0;

  // Presentation mode: enlarge and auto-cycle through sections
  const sections = ['kpis', 'workload', 'bottlenecks', 'trends', 'throughput', 'breakdowns', 'overdue', 'deliverables'];
  const [cycle, setCycle] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!presentation) {
      setCycle(-1);
      return;
    }
    setCycle(0);
    const id = window.setInterval(() => setCycle((i) => (i + 1) % sections.length), 8000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentation]);
  useEffect(() => {
    if (cycle < 0) return;
    rootRef.current?.querySelector(`[data-section="${sections[cycle]}"]`)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle]);

  const chartH = presentation ? 340 : 240;

  return (
    <div ref={rootRef} className={cn('mx-auto max-w-[1800px] px-3 pb-10 pt-4 sm:px-6 sm:pt-6', presentation && 'text-[1.06rem]')}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h2 className={cn('font-semibold tracking-tight', presentation ? 'text-3xl' : 'text-2xl')}>Labeling team overview</h2>
          <p className="text-sm text-fg-muted">Branded plan · {kpi.total} tasks · as of today</p>
        </div>
        <Segmented
          size="sm"
          ariaLabel="Day counting"
          value={working ? 'working' : 'calendar'}
          onChange={(v) => setSettings({ workingDays: v === 'working' })}
          options={[
            { value: 'calendar', label: 'Calendar days' },
            { value: 'working', label: 'Working days', title: 'Sun–Thu work week (Jordan)' },
          ]}
        />
        {!presentation && (
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('report')}>
              <Printer className="h-4 w-4" /> Weekly report
            </Button>
            <Button variant="primary" size="sm" onClick={() => useUI.getState().set({ newTaskOpen: true, newTaskPreset: undefined })}>
              <Plus className="h-4 w-4" /> New task
            </Button>
          </>
        )}
        {presentation && (
          <Button variant="outline" size="sm" onClick={() => setPresentation(false)}>
            <X className="h-4 w-4" /> Exit presentation
          </Button>
        )}
      </div>

      {!presentation && review.length > 0 && (
        <button
          onClick={() => navigate('my-day')}
          data-testid="dashboard-review-banner"
          className="mb-3 flex w-full items-center gap-2 rounded-xl bg-st-pink-bg px-3 py-2.5 text-left text-sm font-medium text-st-pink-fg ring-1 ring-inset ring-st-pink/30 hover:brightness-[0.98]"
        >
          <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden />
          <span className="flex-1">
            <strong className="font-semibold">{review.length} waiting for your review</strong> · oldest sent {review[0].days} working days ago
          </span>
          <span className="text-xs font-semibold underline">Open review queue</span>
        </button>
      )}

      <Section id="kpis" active={sections[cycle] === 'kpis'}>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8" data-tour="kpis">
          <Stat label="Total tasks" value={kpi.total} icon={<ListTodo className="h-4 w-4" />} onClick={() => navigate('team')} />
          <Stat label="Active" value={kpi.active} icon={<Layers className="h-4 w-4" />} tone="brand" onClick={() => navigate('tasks', { query: { view: 'active' } })} />
          <Stat
            label="Awaiting CMC"
            value={kpi.planned}
            hint={kpi.atRisk ? `${kpi.atRisk} with planning risk` : 'not counted as active'}
            icon={<PackageOpen className="h-4 w-4" />}
            onClick={() => navigate('tasks', { query: { view: 'planned' } })}
          />
          <Stat label="Completed" value={kpi.completed} icon={<CheckCircle2 className="h-4 w-4" />} tone="success" onClick={() => navigate('tasks', { query: { view: 'completed' } })} />
          <Stat label="Completion rate" value={`${kpi.rate}%`} hint="excl. awaiting CMC, dropped, on hold, fulfilled" icon={<Gauge className="h-4 w-4" />} />
          <Stat label="Overdue" value={kpi.overdue} icon={<AlarmClock className="h-4 w-4" />} tone="danger" onClick={() => navigate('tasks', { query: { view: 'overdue' } })} />
          <Stat label="Active deliverables" value={kpi.docs} hint="quantities on active tasks" icon={<FileStack className="h-4 w-4" />} />
          <Stat label="Avg total turnaround" value={avg.total == null ? '—' : `${avg.total}${unit}`} hint="CMC → uploaded" icon={<Timer className="h-4 w-4" />} />
        </div>
      </Section>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Section id="workload" active={sections[cycle] === 'workload'} className="xl:col-span-7">
          <Card className="h-full">
            <CardHeader title="Team workload" subtitle="Tap a person to open their plan" icon={<Layers className="h-4 w-4 text-fg-muted" />} action={<Legend items={[{ label: 'Completed', color: c.completed }, { label: 'Active', color: c.active }, { label: 'Overdue', color: c.overdue }]} />} />
            <div className="px-2 pb-3 pt-2" style={{ height: chartH + 20 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={workloadData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barCategoryGap={10}>
                  <CartesianGrid horizontal={false} stroke={c.grid} />
                  <XAxis type="number" {...axisProps(c)} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={64} {...axisProps(c)} tick={{ fill: c.text, fontSize: 12, fontWeight: 600 }} />
                  <RTooltip content={<ChartTooltip />} cursor={{ fill: c.grid, opacity: 0.6 }} />
                  {(['Completed', 'Active', 'Overdue'] as const).map((k, i) => (
                    <Bar
                      key={k}
                      dataKey={k}
                      stackId="a"
                      fill={k === 'Completed' ? c.completed : k === 'Active' ? c.active : c.overdue}
                      stroke={c.surface}
                      strokeWidth={2}
                      radius={i === 2 ? [0, 4, 4, 0] : 0}
                      className="cursor-pointer"
                      onClick={(d: { name?: string }) => d?.name && navigate('team', { query: { assignee: d.name } })}
                      isAnimationActive={!reduce}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Section>

        <Section id="bottlenecks" active={sections[cycle] === 'bottlenecks'} className="xl:col-span-5">
          <Card className="h-full">
            <CardHeader title="Where work is waiting" subtitle="Open tasks by who they're pending with · RA = awaiting CMC (planned, not labeling overdue)" icon={<Clock4 className="h-4 w-4 text-st-pink" />} />
            <div className="space-y-2.5 px-4 pb-4 pt-3 sm:px-5">
              {bn.map((b) => (
                <div key={b.party}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                    <span className={cn('font-semibold', b.party === 'Labeling' ? 'text-brand-700 dark:text-brand-300' : 'text-fg')}>
                      {b.party === 'Labeling' ? 'Labeling (us)' : b.party}
                    </span>
                    <span className="tnum text-xs text-fg-muted">
                      <strong className="text-sm text-fg">{b.count}</strong> tasks{b.avgDays != null ? ` · avg ${b.avgDays}${unit} waiting` : ''}
                      {b.overdue ? ` · ${b.overdue} overdue` : ''}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(b.count / maxBn) * 100}%`, background: b.party === 'Labeling' ? c.single : c.muted }} />
                  </div>
                </div>
              ))}
              <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs leading-relaxed text-fg-muted">
                <strong className="text-fg">{external}</strong> active tasks are waiting on other departments (Design, SR, PV, RA) vs <strong className="text-fg">{internal}</strong> on Labeling. “Avg waiting” counts days since the last
                recorded step. SR and PV in parallel count for both.
              </p>
            </div>
          </Card>
        </Section>

        <Section id="trends" active={sections[cycle] === 'trends'} className="xl:col-span-7">
          <Card className="h-full">
            <CardHeader
              title="Turnaround trends"
              subtitle={`Average ${working ? 'working' : 'calendar'} days, by month the step finished`}
              icon={<TrendingUp className="h-4 w-4 text-fg-muted" />}
              action={
                <div className="flex items-center gap-3">
                  <Legend items={[{ label: 'Design', color: c.design }, { label: 'SR', color: c.sr }, { label: 'PV', color: c.pv }]} />
                  <Button variant="ghost" size="icon-sm" aria-label={trendTable ? 'Show chart' : 'Show table'} onClick={() => setTrendTable((v) => !v)}>
                    <Table2 className="h-4 w-4" />
                  </Button>
                </div>
              }
            />
            {trendTable ? (
              <div className="overflow-x-auto px-4 pb-4 pt-2 sm:px-5">
                <table className="tnum w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-fg-muted">
                      <th className="py-1.5 font-medium">Month</th>
                      <th className="font-medium">Design</th>
                      <th className="font-medium">SR</th>
                      <th className="font-medium">PV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trend.map((r) => (
                      <tr key={r.month} className="border-t border-line">
                        <td className="py-1.5 font-medium">{r.month}</td>
                        <td>{r.Design ?? '—'}</td>
                        <td>{r.SR ?? '—'}</td>
                        <td>{r.PV ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-2 pb-3 pt-2" style={{ height: chartH }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend} margin={{ left: 0, right: 60, top: 12, bottom: 4 }}>
                    <CartesianGrid vertical={false} stroke={c.grid} />
                    <XAxis dataKey="month" {...axisProps(c)} />
                    <YAxis {...axisProps(c)} width={32} allowDecimals={false} />
                    <RTooltip content={<ChartTooltip unit={unit} />} cursor={{ stroke: c.axis, strokeDasharray: '3 3' }} />
                    {(['Design', 'SR', 'PV'] as const).map((k) => {
                      const col = k === 'Design' ? c.design : k === 'SR' ? c.sr : c.pv;
                      return (
                      <Line key={k} type="monotone" dataKey={k} name={k} stroke={col} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: c.surface, fill: col }} activeDot={{ r: 6, fill: col, stroke: c.surface, strokeWidth: 2 }} connectNulls isAnimationActive={!reduce}>
                        <LabelList dataKey={k} position="right" content={(p) => (p.index === trend.length - 1 && p.value != null ? <text x={Number(p.x) + 8} y={Number(p.y) + 4} fontSize={11} fill={c.text} fontWeight={600}>{k}</text> : null)} />
                      </Line>
                      );
                    })}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="grid grid-cols-4 gap-2 border-t border-line px-4 py-3 text-center sm:px-5">
              {(
                [
                  ['Design', avg.design],
                  ['SR', avg.sr],
                  ['PV', avg.pv],
                  ['Upload', avg.upload],
                ] as const
              ).map(([l, v]) => (
                <div key={l}>
                  <div className="text-[11px] font-medium text-fg-muted">{l} avg</div>
                  <div className="tnum text-lg font-semibold">{v ?? '—'}<span className="text-xs font-medium text-fg-muted">{v != null ? unit : ''}</span></div>
                </div>
              ))}
            </div>
          </Card>
        </Section>

        <Section id="throughput" active={sections[cycle] === 'throughput'} className="xl:col-span-5">
          <Card className="h-full">
            <CardHeader title="Throughput" subtitle="Completed per month" icon={<CheckCircle2 className="h-4 w-4 text-success" />} />
            <div className="grid grid-cols-1 gap-2 px-2 pb-3 pt-2 sm:grid-cols-2">
              {(['Tasks', 'Deliverables'] as const).map((k) => (
                <div key={k}>
                  <p className="px-3 text-xs font-semibold text-fg-muted">{k}</p>
                  <div style={{ height: chartH - 20 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={thru} margin={{ left: -18, right: 4, top: 16, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke={c.grid} />
                        <XAxis dataKey="month" {...axisProps(c)} interval={0} />
                        <YAxis {...axisProps(c)} allowDecimals={false} />
                        <RTooltip content={<ChartTooltip />} cursor={{ fill: c.grid, opacity: 0.6 }} />
                        <Bar dataKey={k} fill={k === 'Tasks' ? c.completed : c.active} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={!reduce}>
                          <LabelList dataKey={k} position="top" fontSize={10} fill={c.axis} formatter={(v: unknown) => (v ? String(v) : '')} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </Section>

        <Section id="breakdowns" active={sections[cycle] === 'breakdowns'} className="xl:col-span-12">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {(
              [
                ['By country (top 10)', byCountry],
                ['By RA division', byDivision],
                ['Top 10 submission types', byType],
              ] as const
            ).map(([title, data]) => (
              <Card key={title}>
                <CardHeader title={title} subtitle="Number of tasks" />
                <div className="px-2 pb-3 pt-1" style={{ height: Math.max(160, data.length * 26 + 30) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} layout="vertical" margin={{ left: 4, right: 28, top: 4, bottom: 4 }} barCategoryGap={4}>
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="name" width={130} {...axisProps(c)} tick={{ fill: c.text, fontSize: 11 }} interval={0} />
                      <RTooltip content={<ChartTooltip />} cursor={{ fill: c.grid, opacity: 0.6 }} />
                      <Bar dataKey="value" name="Tasks" fill={c.single} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={!reduce}>
                        {data.map((_, i) => (
                          <Cell key={i} fill={c.single} />
                        ))}
                        <LabelList dataKey="value" position="right" fontSize={11} fill={c.axis} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            ))}
          </div>
        </Section>

        <Section id="overdue" active={sections[cycle] === 'overdue'} className="xl:col-span-7">
          <Card className="h-full">
            <CardHeader title="Overdue" subtitle={`${overdueList.length} tasks past their deadline`} icon={<AlarmClock className="h-4 w-4 text-danger" />} />
            <div className="max-h-[420px] overflow-auto px-2 pb-3 pt-2 scrollbar-thin sm:px-3">
              {overdueList.length === 0 ? (
                <p className="py-8 text-center text-sm text-fg-muted">No overdue tasks — great work, team.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-surface text-left text-xs text-fg-muted">
                    <tr>
                      <th className="px-2 py-2 font-medium">Product</th>
                      <th className="px-2 py-2 font-medium">Assignee</th>
                      <th className="px-2 py-2 text-right font-medium">Days late</th>
                      <th className="hidden px-2 py-2 font-medium sm:table-cell">Pending with</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdueList.map((t) => {
                      const d = map.get(t.appId)!;
                      return (
                        <tr key={t.appId} className="cursor-pointer border-t border-line hover:bg-surface-2/60" onClick={() => openTask(t.appId)}>
                          <td className="max-w-[260px] px-2 py-2">
                            <div className="truncate font-medium">{t.productName}</div>
                            <div className="truncate text-xs text-fg-muted">{t.countries.join(', ')}</div>
                          </td>
                          <td className="px-2 py-2">
                            <span className="flex items-center gap-1.5">
                              <Avatar name={t.assignee} size="xs" /> {t.assignee ?? '—'}
                            </span>
                          </td>
                          <td className="tnum px-2 py-2 text-right font-semibold text-danger">{-(d.daysLeft ?? 0)}</td>
                          <td className="hidden px-2 py-2 sm:table-cell">{d.pendingWith ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
        </Section>

        <Section id="balancer" className="xl:col-span-5">
          <Card className="h-full">
            <CardHeader title="Workload balancer" subtitle="Active deliverables per member" icon={<Scale className="h-4 w-4 text-fg-muted" />} />
            <div className="space-y-2.5 px-4 pb-4 pt-3 sm:px-5">
              {(() => {
                const max = Math.max(1, ...loads.map((l) => l.activeDeliverables));
                const avgD = loads.filter((l) => l.total).reduce((s, l) => s + l.activeDeliverables, 0) / Math.max(1, loads.filter((l) => l.total).length);
                return (
                  <>
                    {loads.map((l) => (
                      <button key={l.member} className="block w-full text-left" onClick={() => navigate('team', { query: { assignee: l.member } })}>
                        <div className="mb-1 flex items-center gap-2 text-sm">
                          <Avatar name={l.member} size="xs" />
                          <span className="font-medium">{l.member}</span>
                          <span className="tnum ml-auto text-xs text-fg-muted">
                            <strong className="text-sm text-fg">{l.activeDeliverables}</strong> docs · {l.active} tasks
                          </span>
                        </div>
                        <div className="relative h-2.5 rounded-full bg-surface-2">
                          <div className="h-full rounded-full" style={{ width: `${(l.activeDeliverables / max) * 100}%`, background: c.active }} />
                          <span className="absolute top-[-3px] h-4 w-0.5 rounded bg-fg-subtle" style={{ left: `${(avgD / max) * 100}%` }} title="Team average" aria-hidden />
                        </div>
                      </button>
                    ))}
                    {hint && <p className="rounded-xl bg-brand-500/[0.07] px-3 py-2 text-xs font-medium text-fg">💡 {hint}</p>}
                  </>
                );
              })()}
            </div>
          </Card>
        </Section>

        <Section id="deliverables" active={sections[cycle] === 'deliverables'} className="xl:col-span-12">
          <DeliverableSummary tasks={tasks} />
        </Section>
      </div>
    </div>
  );
}
