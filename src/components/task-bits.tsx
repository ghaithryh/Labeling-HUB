import { AlarmClock, CalendarClock, Globe2, PackageOpen } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Pill } from './ui/primitives';
import { STAGE_LABEL, STAGE_TONE, type Tone } from '@/domain/stage';
import { formatDate, relativeDays } from '@/domain/dates';
import type { Stage, Status } from '@/domain/types';
import type { Derived } from '@/store/derived';

export function StagePill({ stage, short, className }: { stage: Stage; short?: boolean; className?: string }) {
  return (
    <Pill tone={STAGE_TONE[stage]} dot className={className}>
      {short ? stage : STAGE_LABEL[stage]}
    </Pill>
  );
}

export const STATUS_TONE: Record<Status, Tone | 'neutral'> = {
  'Not-Started': 'neutral',
  'In-Process': 'violet',
  'Mock-up cycle': 'pink',
  'On-hold': 'orange',
  Completed: 'green',
  'Completed - On hold': 'orange',
  'Completed - Dropped': 'orange',
  Dropped: 'orange',
  'Already Fulfilled': 'blue',
};

export function StatusPill({ status, className }: { status: Status; className?: string }) {
  return (
    <Pill tone={STATUS_TONE[status]} className={className}>
      {status}
    </Pill>
  );
}

export function CountryChips({ countries, max = 3, className }: { countries: string[]; max?: number; className?: string }) {
  if (!countries.length) return <span className="text-xs text-fg-subtle">—</span>;
  const shown = countries.slice(0, max);
  const more = countries.length - shown.length;
  return (
    <span className={cn('inline-flex min-w-0 flex-wrap items-center gap-1', className)}>
      {shown.map((c) => (
        <span key={c} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-fg-muted ring-1 ring-inset ring-line">
          <Globe2 className="h-3 w-3 opacity-60" aria-hidden />
          {c}
        </span>
      ))}
      {more > 0 && (
        <span className="rounded-md px-1 text-[11px] font-medium text-fg-subtle" title={countries.join(', ')}>
          +{more}
        </span>
      )}
    </span>
  );
}

export function DeadlineChip({
  deadline,
  d,
  compact,
  className,
}: {
  deadline?: string;
  d: Pick<Derived, 'overdue' | 'dueSoon' | 'daysLeft' | 'finished'> & Partial<Pick<Derived, 'planned' | 'planningRisk'>>;
  compact?: boolean;
  className?: string;
}) {
  if (!deadline) return <span className={cn('text-xs text-fg-subtle', className)}>No deadline</span>;
  // Planned (awaiting CMC) tasks are never "overdue" — they carry a separate planning risk.
  const risk = d.planned ? d.planningRisk : null;
  const tone = d.overdue
    ? 'text-danger-fg bg-danger-bg'
    : risk
      ? 'text-st-orange-fg bg-st-orange-bg ring-1 ring-inset ring-st-orange/40'
      : d.dueSoon
        ? 'text-st-orange-fg bg-st-orange-bg'
        : 'text-fg-muted bg-surface-2';
  const Icon = d.overdue ? AlarmClock : risk ? PackageOpen : CalendarClock;
  const title = d.planned
    ? `Submission deadline · CMC not received yet${risk === 'deadline-passed' ? ' · deadline passed (planning risk)' : risk ? ' · deadline near (planning risk)' : ''}`
    : undefined;
  return (
    <span title={title} className={cn('tnum inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium', d.finished ? 'bg-surface-2 text-fg-subtle' : tone, className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {formatDate(deadline, { year: false })}
      {!compact && !d.finished && d.daysLeft != null && (
        <span className="opacity-80">
          · {d.overdue ? `${-d.daysLeft}d late` : risk ? 'CMC pending' : relativeDays(d.daysLeft)}
        </span>
      )}
      {compact && risk && <span className="sr-only">planning risk, CMC pending</span>}
    </span>
  );
}

export function DocsCount({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cn('tnum inline-flex items-center gap-1 text-xs text-fg-muted', className)} title={`${n} deliverables`}>
      <span className="inline-grid h-5 min-w-5 place-items-center rounded-md bg-surface-2 px-1 font-semibold text-fg ring-1 ring-inset ring-line">{n}</span>
      <span className="hidden xl:inline">docs</span>
    </span>
  );
}

export function Wordmark({ compact, inverted, className }: { compact?: boolean; inverted?: boolean; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      {/* The wordmark is always Hikma red, whatever the theme. */}
      <span className="hikma-wordmark text-[22px] font-bold lowercase leading-none tracking-tight">
        hikma
        <span className="hikma-dot" aria-hidden>
          .
        </span>
      </span>
      {!compact && (
        <>
          <span className={cn('h-5 w-px', inverted ? 'bg-white/25' : 'bg-line-strong')} aria-hidden />
          <span className="leading-tight">
            <span className={cn('block text-sm font-semibold', inverted ? 'text-sidebar-text' : 'text-fg-muted')}>Labeling Hub</span>
          </span>
        </>
      )}
    </div>
  );
}
