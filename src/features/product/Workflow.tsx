import { useState } from 'react';
import { AlertTriangle, Check, ChevronDown, History, RotateCcw, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/primitives';
import { Tooltip } from '@/components/ui/overlays';
import { diffDays, diffWorkingDays, formatDate, todayISO } from '@/domain/dates';
import { milestoneProgress, pvNotRequired, stepDone } from '@/domain/stage';
import { MILESTONE_LABELS, type MilestoneKey, type Step, type Tag, type Task } from '@/domain/types';
import { useApp } from '@/store';
import { actions } from './taskActions';

const TAG_CHOICES: Tag[] = ['NA', 'Unified', 'DL'];

/** Steps that must not be later than this one (used for out-of-order warnings). */
const BEFORE: Partial<Record<MilestoneKey, MilestoneKey[]>> = {
  designRequested: ['cmcReceived'],
  mockupReceived: ['designRequested', 'cmcReceived'],
  srSent: ['mockupReceived', 'designRequested'],
  pvSent: ['mockupReceived', 'designRequested'],
  srReceived: ['srSent'],
  pvReceived: ['pvSent'],
  uploadRequested: ['srReceived', 'pvReceived', 'mockupReceived'],
  uploaded: ['uploadRequested'],
};

function outOfOrder(m: Task['m'], k: MilestoneKey): MilestoneKey | null {
  const d = m[k]?.date;
  if (!d) return null;
  for (const prev of BEFORE[k] ?? []) {
    const pd = m[prev]?.date;
    if (pd && pd > d) return prev;
  }
  return null;
}

function StepRow({ task, k, editable, lane }: { task: Task; k: MilestoneKey; editable: boolean; lane?: 'sr' | 'pv' }) {
  const step = task.m[k];
  const done = stepDone(step);
  const warn = outOfOrder(task.m, k);
  const raw = task.raw?.[`m.${k}`];
  const set = (v: Step | undefined) => actions.steps(task, [k], v);
  const isNextTodo = !done;
  return (
    <div className={cn('relative flex gap-3 pb-5 last:pb-0', lane && 'pb-4')}>
      <div className="relative flex flex-col items-center">
        <span
          className={cn(
            'z-[1] grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition-colors',
            done ? (step?.tag ? 'border-st-blue bg-st-blue-bg text-st-blue-fg' : 'border-success bg-success text-white') : 'border-line-strong bg-surface text-fg-subtle',
          )}
          aria-hidden
        >
          {done ? step?.tag ? <span className="text-[9px] font-bold">{step.tag === 'Unified' ? 'U' : step.tag === 'On hold' ? 'OH' : step.tag}</span> : <Check className="h-4 w-4" strokeWidth={3} /> : <span className="h-2 w-2 rounded-full bg-line-strong" />}
        </span>
        <span className="absolute top-7 h-[calc(100%-1.75rem)] w-0.5 bg-line" aria-hidden />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn('text-sm font-medium', done ? 'text-fg' : 'text-fg-muted')}>{MILESTONE_LABELS[k]}</span>
          {step?.date && <span className="tnum text-sm font-semibold text-fg">{formatDate(step.date)}</span>}
          {step?.tag && <span className="rounded-md bg-st-blue-bg px-1.5 py-0.5 text-[11px] font-semibold text-st-blue-fg">{step.tag}</span>}
          {warn && (
            <Tooltip content={`Earlier than “${MILESTONE_LABELS[warn]}” (${formatDate(task.m[warn]?.date)})`}>
              <span className="inline-flex items-center gap-1 rounded-md bg-st-orange-bg px-1.5 py-0.5 text-[11px] font-medium text-st-orange-fg">
                <AlertTriangle className="h-3 w-3" /> Out of order
              </span>
            </Tooltip>
          )}
          {raw !== undefined && !done && (
            <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] text-fg-muted ring-1 ring-line" title="Original Excel value, exported unchanged">
              Excel: “{String(raw)}”
            </span>
          )}
        </div>
        {editable && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <input
              type="date"
              aria-label={`${MILESTONE_LABELS[k]} date`}
              value={step?.date ?? ''}
              max="2100-12-31"
              onChange={(e) => e.target.value && set({ date: e.target.value })}
              className="tnum h-9 rounded-lg border border-line bg-surface px-2 text-sm text-fg focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
            />
            <Button
              size="sm"
              variant={isNextTodo ? 'primary' : 'secondary'}
              className="h-9 px-3"
              onClick={() => set({ date: todayISO() })}
              disabled={step?.date === todayISO()}
            >
              Today
            </Button>
            {TAG_CHOICES.map((tag) => (
              <button
                key={tag}
                onClick={() => set(step?.tag === tag ? undefined : { tag })}
                aria-pressed={step?.tag === tag}
                className={cn(
                  'h-9 rounded-lg border px-2.5 text-xs font-semibold transition-colors',
                  step?.tag === tag ? 'border-st-blue bg-st-blue-bg text-st-blue-fg' : 'border-line text-fg-muted hover:bg-surface-2',
                )}
              >
                {tag}
              </button>
            ))}
            {done && (
              <Button size="icon-sm" variant="ghost" className="h-9 w-9" aria-label={`Clear ${MILESTONE_LABELS[k]}`} onClick={() => set(undefined)}>
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Duration({ label, a, b, working }: { label: string; a?: string; b?: string; working: boolean }) {
  if (!a || !b) return null;
  const n = working ? diffWorkingDays(a, b) : diffDays(a, b);
  if (n < 0) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-fg-muted ring-1 ring-line">
      {label} took <span className="tnum font-semibold text-fg">{n}</span> {working ? 'working ' : ''}day{n === 1 ? '' : 's'}
    </span>
  );
}

export function Workflow({ task, editable }: { task: Task; editable: boolean }) {
  const working = useApp((s) => s.settings.workingDays);
  const [showRounds, setShowRounds] = useState(false);
  const prog = milestoneProgress(task.m);
  const pct = Math.round((prog.done / prog.total) * 100);
  const m = task.m;
  const pvNA = pvNotRequired(m);
  return (
    <div>
      <div className="mb-4 rounded-xl border border-line bg-surface-2/60 p-3">
        <div className="flex items-center justify-between text-xs font-medium text-fg-muted">
          <span>
            <span className="tnum text-sm font-semibold text-fg">{prog.done}</span> of {prog.total} recorded
          </span>
          <span className="tnum">{pct}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Milestones recorded">
          <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-400 transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Duration label="Design" a={m.designRequested?.date} b={m.mockupReceived?.date} working={working} />
          <Duration label="SR" a={m.srSent?.date} b={m.srReceived?.date} working={working} />
          <Duration label="PV" a={m.pvSent?.date} b={m.pvReceived?.date} working={working} />
          <Duration label="Upload" a={m.uploadRequested?.date} b={m.uploaded?.date} working={working} />
          <Duration label="Overall" a={m.cmcReceived?.date} b={m.uploaded?.date} working={working} />
        </div>
      </div>

      {task.cycles.length > 0 && (
        <div className="mb-4 rounded-xl border border-line">
          <button className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium" onClick={() => setShowRounds((v) => !v)} aria-expanded={showRounds}>
            <span className="flex items-center gap-2">
              <History className="h-4 w-4 text-fg-muted" /> {task.cycles.length} previous review round{task.cycles.length > 1 ? 's' : ''}
            </span>
            <ChevronDown className={cn('h-4 w-4 transition-transform', showRounds && 'rotate-180')} />
          </button>
          {showRounds && (
            <ol className="space-y-2 border-t border-line px-3 py-3">
              {task.cycles.map((c) => (
                <li key={c.round} className="text-xs text-fg-muted">
                  <span className="font-semibold text-fg">Round {c.round}</span> · archived {formatDate(c.archivedAt)} by {c.by}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(Object.keys(c.m) as MilestoneKey[]).map((k) => (
                      <span key={k} className="rounded-md bg-surface-2 px-1.5 py-0.5">
                        {MILESTONE_LABELS[k]}: <span className="tnum font-medium text-fg">{c.m[k]?.date ? formatDate(c.m[k]!.date) : c.m[k]?.tag}</span>
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      <div className="pl-0.5">
        <StepRow task={task} k="cmcReceived" editable={editable} />
        <StepRow task={task} k="designRequested" editable={editable} />
        <StepRow task={task} k="mockupReceived" editable={editable} />
        <div className="relative pb-5">
          <span className="absolute left-[13px] top-0 h-full w-0.5 bg-line" aria-hidden />
          <div className="relative ml-10 grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div className="rounded-xl border border-st-pink/30 bg-st-pink-bg/40 p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-st-pink-fg">Second Review (SR)</p>
              <StepRow task={task} k="srSent" editable={editable} lane="sr" />
              <StepRow task={task} k="srReceived" editable={editable} lane="sr" />
            </div>
            <div className={cn('rounded-xl border p-3', pvNA ? 'border-line bg-surface-2/60' : 'border-st-pink/30 bg-st-pink-bg/40')}>
              <p className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-st-pink-fg">
                <span>PV review {pvNA && <span className="ml-1 rounded bg-st-blue-bg px-1 text-st-blue-fg">not required</span>}</span>
              </p>
              <StepRow task={task} k="pvSent" editable={editable} lane="pv" />
              <StepRow task={task} k="pvReceived" editable={editable} lane="pv" />
            </div>
          </div>
        </div>
        <StepRow task={task} k="uploadRequested" editable={editable} />
        <StepRow task={task} k="uploaded" editable={editable} />
      </div>

      {editable && (
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="outline" size="sm" onClick={() => actions.round(task)} disabled={!task.m.mockupReceived && !task.m.srSent && !task.m.pvSent}>
            <RotateCcw className="h-4 w-4" /> Add another review round
          </Button>
          <span className="text-xs text-fg-subtle">Archives the mockup / SR / PV dates as round {(task.cycles.at(-1)?.round ?? 0) + 1} and clears them.</span>
        </div>
      )}
    </div>
  );
}
