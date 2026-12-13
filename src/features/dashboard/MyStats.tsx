import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { CheckCircle2, FileStack, Timer, TrendingUp } from 'lucide-react';
import { useApp } from '@/store';
import { useDerivedMap, useTaskList } from '@/store/derived';
import { completedOn } from '@/domain/metrics';
import { totalDeliverables } from '@/domain/overdue';
import { Card, CardHeader, Segmented, Stat } from '@/components/ui/primitives';
import { avgTurnarounds, throughput } from './stats';
import { axisProps, ChartTooltip, useChartColors } from './chartKit';
import { useReducedMotion } from '@/lib/useMedia';
import { isSupervisor } from '@/domain/permissions';

export default function MyStats() {
  const user = useApp((s) => s.user)!;
  const working = useApp((s) => s.settings.workingDays);
  const setSettings = useApp((s) => s.setSettings);
  const all = useTaskList();
  const { map, today } = useDerivedMap();
  const c = useChartColors();
  const reduce = useReducedMotion();
  const mine = useMemo(() => (isSupervisor(user) ? all : all.filter((t) => t.assignee === user)), [all, user]);
  const thru = useMemo(() => throughput(mine), [mine]);
  const avg = useMemo(() => avgTurnarounds(mine, working), [mine, working]);
  const ym = today.slice(0, 7);
  const doneMonth = mine.filter((t) => map.get(t.appId)!.stage === 'Completed' && completedOn(t)?.startsWith(ym));
  const docsMonth = doneMonth.reduce((s, t) => s + totalDeliverables(t), 0);
  const completed = mine.filter((t) => map.get(t.appId)!.stage === 'Completed').length;
  const unit = working ? ' wd' : ' d';

  return (
    <div className="mx-auto max-w-[1400px] px-3 pb-10 pt-4 sm:px-6 sm:pt-6">
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="mr-auto">
          <h2 className="text-2xl font-semibold tracking-tight">My stats</h2>
          <p className="text-sm text-fg-muted">{user} · {mine.length} tasks in the plan</p>
        </div>
        <Segmented
          size="sm"
          value={working ? 'working' : 'calendar'}
          onChange={(v) => setSettings({ workingDays: v === 'working' })}
          options={[
            { value: 'calendar', label: 'Calendar days' },
            { value: 'working', label: 'Working days' },
          ]}
        />
      </div>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat label="Completed (all time)" value={completed} icon={<CheckCircle2 className="h-4 w-4" />} tone="success" />
        <Stat label="Completed this month" value={doneMonth.length} icon={<TrendingUp className="h-4 w-4" />} tone="brand" />
        <Stat label="Deliverables this month" value={docsMonth} icon={<FileStack className="h-4 w-4" />} />
        <Stat label="Avg total turnaround" value={avg.total == null ? '—' : `${avg.total}${unit}`} icon={<Timer className="h-4 w-4" />} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Throughput" subtitle="Tasks completed per month" />
          <div className="h-[260px] px-2 pb-3 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={thru} margin={{ left: -16, right: 8, top: 16 }}>
                <CartesianGrid vertical={false} stroke={c.grid} />
                <XAxis dataKey="month" {...axisProps(c)} />
                <YAxis {...axisProps(c)} allowDecimals={false} />
                <RTooltip content={<ChartTooltip />} cursor={{ fill: c.grid, opacity: 0.6 }} />
                <Bar dataKey="Tasks" fill={c.completed} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={!reduce}>
                  <LabelList dataKey="Tasks" position="top" fontSize={11} fill={c.axis} formatter={(v: unknown) => (v ? String(v) : '')} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="Average turnaround" subtitle={working ? 'Working days (Sun–Thu)' : 'Calendar days'} />
          <ul className="divide-y divide-line px-4 pb-3 pt-2 sm:px-5">
            {(
              [
                ['Design (request → mockup)', avg.design],
                ['SR (sent → received)', avg.sr],
                ['PV (sent → received)', avg.pv],
                ['Upload (request → uploaded)', avg.upload],
                ['Total (CMC → uploaded)', avg.total],
              ] as const
            ).map(([l, v]) => (
              <li key={l} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-fg-muted">{l}</span>
                <span className="tnum font-semibold">{v == null ? '—' : `${v}${unit}`}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
