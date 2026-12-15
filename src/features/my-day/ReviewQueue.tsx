// The supervisor's review desk: work the team has sent for second review (SR), oldest first.
import { CheckCheck, ClipboardCheck, PartyPopper } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp } from '@/store';
import type { Derived } from '@/store/derived';
import { openTask } from '@/app/router';
import { formatDate } from '@/domain/dates';
import type { ReviewItem } from '@/domain/review';
import { Avatar } from '@/components/Avatar';
import { Card, CardHeader, EmptyState } from '@/components/ui/primitives';
import { CountryChips, DeadlineChip } from '@/components/task-bits';
import { DeliverableChip } from '@/components/deliverables';
import { actions } from '../product/taskActions';

export function ReviewQueue({ items, map, first, limit = 12 }: { items: ReviewItem[]; map: Map<string, Derived>; first: string; limit?: number }) {
  const presentation = useApp((s) => s.presentation);
  const followUpDays = useApp((s) => s.settings.followUpDays);
  return (
    <Card data-tour="needs-action" data-testid="review-queue">
      <CardHeader
        title="Waiting for your review"
        subtitle="Second review (SR) of the team's work · oldest first"
        icon={<ClipboardCheck className="h-4 w-4 text-st-pink" />}
        action={items.length ? <span className="tnum rounded-full bg-st-pink-bg px-2 py-0.5 text-xs font-semibold text-st-pink-fg">{items.length}</span> : undefined}
      />
      <div className="p-2 sm:p-3">
        {items.length === 0 ? (
          <EmptyState icon={<PartyPopper className="h-5 w-5" />} title={`Nothing to review, ${first}`} body="When the team sends work for second review it appears here." />
        ) : (
          <ul className="divide-y divide-line">
            {items.slice(0, limit).map((it) => {
              const t = it.task;
              const d = map.get(t.appId)!;
              const late = it.days > followUpDays;
              return (
                <li key={t.appId} className="flex flex-col gap-2 rounded-xl px-2 py-2.5 hover:bg-surface-2/60 sm:flex-row sm:items-center" data-testid="review-item" data-appid={t.appId}>
                  <button className="min-w-0 flex-1 text-left" onClick={() => openTask(t.appId)}>
                    <div className="flex items-center gap-2">
                      <Avatar name={t.assignee} size="xs" />
                      <span className="truncate text-sm font-semibold text-fg" data-testid="review-product">{t.productName}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-fg-muted">from {t.assignee ?? 'unassigned'}</span>
                      <CountryChips countries={t.countries} max={2} />
                      <span className={cn('tnum rounded-md px-1.5 py-0.5 text-[11px] font-semibold', late ? 'bg-st-orange-bg text-st-orange-fg' : 'bg-surface-2 text-fg-muted')}>
                        {it.sentOn ? `sent ${formatDate(it.sentOn, { year: false })} · ${it.days}wd` : 'send date not recorded'}
                      </span>
                      <DeadlineChip deadline={t.deadline} d={d} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {it.deliverables.length ? (
                        it.deliverables.map((dv) => <DeliverableChip key={dv.key} d={dv} size="xs" />)
                      ) : (
                        <span className="text-[11px] text-fg-subtle">Whole task</span>
                      )}
                    </div>
                  </button>
                  {!presentation && (
                    <button
                      onClick={() => actions.reviewDone(t)}
                      className="tap inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-500/10 px-3.5 text-sm font-semibold text-brand-700 ring-1 ring-inset ring-brand-500/30 hover:bg-brand-500/15 dark:text-brand-300 sm:h-9"
                    >
                      <CheckCheck className="h-4 w-4" /> Review done — today
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {items.length > limit && <p className="px-2 pt-2 text-xs text-fg-subtle">+{items.length - limit} more · oldest are shown first</p>}
      </div>
    </Card>
  );
}
