import { ChevronRight, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Task } from '@/domain/types';
import type { Derived } from '@/store/derived';
import { Avatar } from '@/components/Avatar';
import { CountryChips, DeadlineChip, StagePill } from '@/components/task-bits';
import { actions } from '../product/taskActions';
import { DeliverableChips, ProgressText } from '@/components/deliverables';

export function TaskCard({ task, d, editable, showAssignee, onOpen, active }: { task: Task; d: Derived; editable: boolean; showAssignee?: boolean; onOpen: () => void; active?: boolean }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' ? onOpen() : undefined)}
      className={cn(
        'tap group relative rounded-2xl border bg-surface p-3.5 shadow-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        active ? 'border-brand-400' : 'border-line hover:border-line-strong',
        d.overdue && 'border-l-4 border-l-danger',
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className={cn('line-clamp-2 text-[15px] font-semibold leading-snug', d.finished ? 'text-fg-muted' : 'text-fg')}>{task.productName}</p>
          <p className="mt-0.5 truncate text-xs text-fg-muted">{task.submissionType || '—'}</p>
        </div>
        {showAssignee && <Avatar name={task.assignee} size="sm" />}
        <ChevronRight className="mt-0.5 h-5 w-5 shrink-0 text-fg-subtle" />
      </div>
      <DeliverableChips task={task} className="mt-2" />
      <CountryChips countries={task.countries} max={3} className="mt-2" />
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <StagePill stage={d.stage} />
        <DeadlineChip deadline={task.deadline} d={d} />
        <span className="tnum ml-auto text-xs font-medium text-fg-muted">
          <ProgressText task={task} className="mr-1.5" />
          {d.deliverables} docs
        </span>
      </div>
      {editable && d.next && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            actions.today(task, d.next!.steps);
          }}
          className="tap mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-500/30 bg-brand-500/[0.06] text-sm font-semibold text-brand-700 active:bg-brand-500/15 dark:text-brand-300"
        >
          <Zap className="h-4 w-4" /> {d.next.label}
        </button>
      )}
    </div>
  );
}
