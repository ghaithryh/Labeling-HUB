import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as HoverCard from '@radix-ui/react-hover-card';
import { ArrowDown, ArrowUp, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Task } from '@/domain/types';
import { MONTH_NAMES } from '@/domain/types';
import type { Derived } from '@/store/derived';
import { useApp } from '@/store';
import { canEditTask } from '@/domain/permissions';
import { Avatar } from '@/components/Avatar';
import { DeliverableChips } from '@/components/deliverables';
import { deliverableProgress } from '@/domain/deliverables';
import { CountryChips, DeadlineChip, StagePill } from '@/components/task-bits';
import { Checkbox } from '@/components/ui/primitives';
import { formatDate } from '@/domain/dates';
import { STATUSES, type Status } from '@/domain/types';
import { STATUS_TONE } from '@/components/task-bits';
import type { ColumnId } from '@/store/prefs';
import { actions } from '../product/taskActions';
import { TaskContextMenu } from './TaskMenus';
import { milestoneProgress } from '@/domain/stage';

export interface ColumnDef {
  id: ColumnId;
  label: string;
  width: number;
  min: number;
  sortable?: boolean;
  render: (t: Task, d: Derived, editable: boolean) => ReactNode;
  className?: string;
}

const STATUS_SELECT_TONE: Record<string, string> = {
  neutral: 'text-fg-muted',
  violet: 'text-st-violet-fg',
  pink: 'text-st-pink-fg',
  orange: 'text-st-orange-fg',
  green: 'text-st-green-fg',
  blue: 'text-st-blue-fg',
};

function ProductPreview({ t, d, children }: { t: Task; d: Derived; children: ReactNode }) {
  const p = milestoneProgress(t.m);
  return (
    <HoverCard.Root openDelay={450} closeDelay={80}>
      <HoverCard.Trigger asChild>{children}</HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content side="right" align="start" sideOffset={10} className="z-50 w-80 rounded-2xl border border-line bg-surface p-4 shadow-pop data-[state=open]:animate-pop-in">
          <p className="text-sm font-semibold text-fg">{t.productName}</p>
          <p className="mt-0.5 text-xs text-fg-muted">
            {t.countries.join(', ')} · {t.submissionType}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <StagePill stage={d.stage} />
            {d.pendingWith && <span className="text-xs text-fg-muted">with {d.pendingWith}</span>}
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${(p.done / p.total) * 100}%` }} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <dt className="text-fg-subtle">Deadline</dt>
            <dd className="tnum text-right font-medium">{t.deadline ? formatDate(t.deadline) : '—'}</dd>
            <dt className="text-fg-subtle">RA person</dt>
            <dd className="truncate text-right font-medium">{t.raPerson ?? '—'}</dd>
            <dt className="text-fg-subtle">Deliverables</dt>
            <dd className="tnum text-right font-medium">{d.deliverables}</dd>
            {d.waiting != null && (
              <>
                <dt className="text-fg-subtle">Waiting</dt>
                <dd className="tnum text-right font-medium">{d.waiting} days</dd>
              </>
            )}
          </dl>
          {(t.notes || t.thread.length > 0) && <p className="mt-3 line-clamp-3 rounded-lg bg-surface-2 p-2 text-xs text-fg-muted">{t.thread.at(-1)?.text ?? t.notes}</p>}
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

export const COLUMN_DEFS: Record<ColumnId, ColumnDef> = {
  product: {
    id: 'product',
    label: 'Product',
    width: 300,
    min: 180,
    sortable: true,
    render: (t, d) => (
      <div className="min-w-0">
        <ProductPreview t={t} d={d}>
          <span className="block truncate font-medium leading-tight text-fg">{t.productName}</span>
        </ProductPreview>
        <DeliverableChips task={t} size="xs" nowrap className="mt-0.5" />
      </div>
    ),
  },
  countries: { id: 'countries', label: 'Country', width: 170, min: 100, sortable: true, render: (t) => <CountryChips countries={t.countries} max={2} className="flex-nowrap" /> },
  type: { id: 'type', label: 'Type', width: 170, min: 100, sortable: true, render: (t) => <span className="block truncate text-fg-muted">{t.submissionType || '—'}</span> },
  stage: { id: 'stage', label: 'Stage', width: 190, min: 120, sortable: true, render: (_t, d) => <StagePill stage={d.stage} /> },
  status: {
    id: 'status',
    label: 'Status',
    width: 160,
    min: 120,
    sortable: true,
    render: (t, _d, editable) =>
      editable ? (
        <select
          aria-label={`Status of ${t.productName}`}
          value={t.status}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => actions.status(t, e.target.value as Status)}
          className={cn('h-8 w-full cursor-pointer truncate rounded-lg border border-transparent bg-transparent px-1.5 text-xs font-semibold hover:border-line focus:border-brand-500 focus:outline-none', STATUS_SELECT_TONE[STATUS_TONE[t.status]])}
        >
          {STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      ) : (
        <span className={cn('px-1.5 text-xs font-semibold', STATUS_SELECT_TONE[STATUS_TONE[t.status]])}>{t.status}</span>
      ),
  },
  assignee: {
    id: 'assignee',
    label: 'Labeling',
    width: 130,
    min: 90,
    sortable: true,
    render: (t) => (
      <span className="flex items-center gap-1.5 truncate">
        <Avatar name={t.assignee} size="xs" />
        <span className="truncate">{t.assignee ?? (t.raw?.assignee ? `“${String(t.raw.assignee)}”` : '—')}</span>
      </span>
    ),
  },
  deadline: { id: 'deadline', label: 'Deadline', width: 170, min: 110, sortable: true, render: (t, d) => <DeadlineChip deadline={t.deadline} d={d} /> },
  next: {
    id: 'next',
    label: 'Next step',
    width: 240,
    min: 150,
    render: (t, d, editable) =>
      d.next && editable ? (
        <button
          onClick={(e) => {
            e.stopPropagation();
            actions.today(t, d.next!.steps);
          }}
          className="tap inline-flex h-8 max-w-full items-center gap-1.5 truncate rounded-lg border border-brand-500/30 bg-brand-500/[0.06] px-2 text-xs font-semibold text-brand-700 hover:bg-brand-500/15 dark:text-brand-300"
          title={`Record: ${d.next.label}`}
        >
          <Zap className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{d.next.label}</span>
        </button>
      ) : d.next ? (
        <span className="truncate text-xs text-fg-subtle">{d.next.label.replace(' — today', '')}</span>
      ) : (
        <span className="text-xs text-fg-subtle">—</span>
      ),
  },
  docs: { id: 'docs', label: 'Docs', width: 80, min: 60, sortable: true, className: 'text-right', render: (t, d) => {
      const p = deliverableProgress(t);
      return (
        <span className="tnum font-semibold" title={p.total ? `${p.done} of ${p.total} deliverables completed · ${d.deliverables} documents` : `${d.deliverables} documents`}>
          {d.deliverables}
        </span>
      );
    } },
  month: { id: 'month', label: 'Month', width: 110, min: 80, sortable: true, render: (t) => <span className="text-fg-muted">{t.month ? MONTH_NAMES[t.month - 1].slice(0, 3) : '—'}</span> },
  division: { id: 'division', label: 'RA division', width: 170, min: 100, sortable: true, render: (t) => <span className="block truncate text-fg-muted">{t.raDivision ?? '—'}</span> },
  raPerson: { id: 'raPerson', label: 'RA person', width: 150, min: 100, sortable: true, render: (t) => <span className="block truncate text-fg-muted">{t.raPerson ?? '—'}</span> },
  request: { id: 'request', label: 'Requested', width: 120, min: 90, sortable: true, render: (t) => <span className="tnum text-fg-muted">{t.requestDate ? formatDate(t.requestDate, { year: false }) : '—'}</span> },
  waiting: {
    id: 'waiting',
    label: 'Waiting',
    width: 100,
    min: 80,
    sortable: true,
    render: (_t, d) => (d.waiting != null ? <span className={cn('tnum text-xs font-medium', d.waiting > 5 ? 'text-st-orange-fg' : 'text-fg-muted')}>{d.waiting}d · {d.pendingWith}</span> : <span className="text-fg-subtle">—</span>),
  },
  priority: { id: 'priority', label: 'Priority', width: 90, min: 70, sortable: true, render: (t) => (t.priority ? <span className="font-semibold text-brand-700 dark:text-brand-300">{t.priority}</span> : <span className="text-fg-subtle">—</span>) },
};

export interface TableGroup {
  key: string;
  label: ReactNode;
  tasks: Task[];
}

export function TaskTable({
  groups,
  derived,
  columns,
  widths,
  onWidth,
  sort,
  onSort,
  density,
  selected,
  onSelect,
  activeId,
  onOpen,
  selectable,
}: {
  groups: TableGroup[];
  derived: Map<string, Derived>;
  columns: ColumnId[];
  widths: Record<string, number>;
  onWidth: (id: string, w: number) => void;
  sort: { key: string; dir: 'asc' | 'desc' };
  onSort: (key: string) => void;
  density: 'compact' | 'comfortable';
  selected: Set<string>;
  onSelect: (ids: string[], on: boolean, range?: boolean) => void;
  activeId?: string;
  onOpen: (id: string) => void;
  selectable: boolean;
}) {
  const user = useApp((s) => s.user);
  const presentation = useApp((s) => s.presentation);
  const flat = useMemo(() => groups.flatMap((g) => g.tasks), [groups]);
  const [focusIdx, setFocusIdx] = useState(() => Math.max(0, flat.findIndex((t) => t.appId === activeId)));
  const bodyRef = useRef<HTMLDivElement>(null);
  const cols = columns.map((c) => COLUMN_DEFS[c]).filter(Boolean);
  const allSelected = flat.length > 0 && flat.every((t) => selected.has(t.appId));
  const someSelected = flat.some((t) => selected.has(t.appId));

  useEffect(() => {
    const i = flat.findIndex((t) => t.appId === activeId);
    if (i >= 0) setFocusIdx(i);
  }, [activeId, flat]);

  useEffect(() => {
    const row = bodyRef.current?.querySelector<HTMLElement>(`[data-row-index="${focusIdx}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [focusIdx]);

  const startResize = (id: string, startX: number, startW: number, min: number) => {
    const move = (e: PointerEvent) => onWidth(id, Math.max(min, startW + e.clientX - startX));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    document.body.style.cursor = 'col-resize';
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'SELECT' || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'ArrowDown' || e.key === 'j') {
      e.preventDefault();
      setFocusIdx((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === 'ArrowUp' || e.key === 'k') {
      e.preventDefault();
      setFocusIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      const t = flat[focusIdx];
      if (t) onOpen(t.appId);
    } else if (e.key === ' ' && selectable) {
      e.preventDefault();
      const t = flat[focusIdx];
      if (t) onSelect([t.appId], !selected.has(t.appId));
    } else if (e.key === 'Home') {
      setFocusIdx(0);
    } else if (e.key === 'End') {
      setFocusIdx(flat.length - 1);
    }
  };

  const rowH = density === 'compact' ? 'h-12' : 'h-[58px]';
  const totalWidth = (selectable ? 44 : 0) + cols.reduce((s, c) => s + (widths[c.id] ?? c.width), 0);
  let index = -1;

  return (
    <div
      className="h-full overflow-auto scrollbar-thin focus:outline-none"
      tabIndex={0}
      role="grid"
      aria-label="Tasks"
      aria-rowcount={flat.length}
      onKeyDown={onKeyDown}
      ref={bodyRef}
    >
      <div style={{ minWidth: totalWidth }} className="text-sm">
        {/* Header */}
        <div role="row" className="sticky top-0 z-10 flex border-b border-line bg-surface-2/95 text-xs font-semibold text-fg-muted backdrop-blur">
          {selectable && (
            <div className="flex w-11 shrink-0 items-center justify-center" role="columnheader">
              <Checkbox label="Select all" checked={allSelected} indeterminate={!allSelected && someSelected} onChange={(on) => onSelect(flat.map((t) => t.appId), on)} />
            </div>
          )}
          {cols.map((c) => {
            const w = widths[c.id] ?? c.width;
            const active = sort.key === c.id;
            return (
              <div key={c.id} role="columnheader" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="group relative flex h-10 shrink-0 items-center" style={{ width: w }}>
                <button
                  disabled={!c.sortable}
                  onClick={() => onSort(c.id)}
                  className={cn('flex h-full w-full items-center gap-1 px-3 text-left uppercase tracking-wide', c.sortable && 'hover:text-fg', active && 'text-fg', c.className?.includes('text-right') && 'justify-end')}
                >
                  {c.label}
                  {active && (sort.dir === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />)}
                </button>
                <span
                  role="separator"
                  aria-label={`Resize ${c.label}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    startResize(c.id, e.clientX, w, c.min);
                  }}
                  onDoubleClick={() => onWidth(c.id, c.width)}
                  className="absolute right-0 top-2 h-6 w-2 cursor-col-resize border-r-2 border-transparent group-hover:border-line-strong"
                />
              </div>
            );
          })}
        </div>
        {/* Body */}
        {groups.map((g) => (
          <div key={g.key} role="rowgroup">
            {groups.length > 1 || g.key !== '_all' ? (
              <div className="sticky top-10 z-[5] flex h-9 items-center gap-2 border-b border-line bg-surface px-3 text-xs font-semibold text-fg" role="row">
                {g.label}
                <span className="tnum rounded-full bg-surface-2 px-1.5 text-fg-muted">{g.tasks.length}</span>
              </div>
            ) : null}
            {g.tasks.map((t) => {
              index++;
              const i = index;
              const d = derived.get(t.appId)!;
              const editable = canEditTask(user, t) && !presentation;
              const isActive = t.appId === activeId;
              const isFocus = i === focusIdx;
              const isSel = selected.has(t.appId);
              return (
                <TaskContextMenu key={t.appId} task={t} d={d}>
                  <div
                    role="row"
                    data-row-index={i}
                    aria-selected={isActive}
                    onClick={(e) => {
                      setFocusIdx(i);
                      if (e.shiftKey && selectable) onSelect([t.appId], true, true);
                      else onOpen(t.appId);
                    }}
                    className={cn(
                      'group flex cursor-pointer items-center border-b border-line/70 transition-colors',
                      rowH,
                      isActive ? 'bg-brand-500/[0.07]' : isSel ? 'bg-brand-500/[0.04]' : 'hover:bg-surface-2/70',
                      isFocus && 'shadow-[inset_3px_0_0_rgb(var(--brand-500))]',
                      d.finished && 'text-fg-muted',
                    )}
                  >
                    {selectable && (
                      <div className="flex w-11 shrink-0 items-center justify-center" onClick={(e) => e.stopPropagation()}>
                        <Checkbox label={`Select ${t.productName}`} checked={isSel} onChange={(on) => onSelect([t.appId], on)} />
                      </div>
                    )}
                    {cols.map((c) => (
                      <div key={c.id} role="gridcell" className={cn('min-w-0 shrink-0 truncate px-3', c.className)} style={{ width: widths[c.id] ?? c.width }}>
                        {c.render(t, d, editable)}
                      </div>
                    ))}
                  </div>
                </TaskContextMenu>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
