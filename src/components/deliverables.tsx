// Deliverable chips + quick editor. Every chip carries an icon and text, never colour alone.
import { useLayoutEffect, useRef, useState } from 'react';
import { Ban, BadgeCheck, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, Eye, History, Images, PauseCircle, PenLine, Undo2, Wrench } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useBreakpoint } from '@/lib/useMedia';
import { useApp } from '@/store';
import { todayISO, formatDate } from '@/domain/dates';
import { formatDateTime } from '@/lib/format';
import {
  applyDeliverableAction,
  availableActions,
  canEditDeliverable,
  canReassignDeliverable,
  DELIVERABLE_ACTION_LABEL,
  DELIVERABLE_SHORT,
  DELIVERABLE_TONE,
  deliverableHistory,
  deliverableProgress,
  describeDeliverableChange,
  effectiveDeliverable,
  stripEffective,
  taskDeliverables,
  type DeliverableAction,
  type EffectiveDeliverable,
} from '@/domain/deliverables';
import { DELIVERABLE_STATUSES, MEMBERS, type Deliverable, type DeliverableStatus, type DocKey, type Member, type Task } from '@/domain/types';
import { Button, Input, Label, Select, TONE_CLASSES, Textarea } from './ui/primitives';
import { Popover, PopoverContent, PopoverTrigger } from './ui/overlays';
import { toast } from './ui/toast';

export const DELIVERABLE_ICON: Record<DeliverableStatus, typeof Circle> = {
  'Not started': Circle,
  'In process': PenLine,
  'Mock-up cycle': Images,
  'In review': Eye,
  'On hold': PauseCircle,
  Dropped: Ban,
  Completed: CheckCircle2,
  'Already fulfilled': BadgeCheck,
};

const ACTION_ICON: Record<DeliverableAction, typeof Circle> = {
  start: PenLine,
  mockup: Images,
  review: Eye,
  reviewBack: Undo2,
  complete: CheckCircle2,
  hold: PauseCircle,
  reopen: Undo2,
};

function tooltip(d: EffectiveDeliverable): string {
  const parts = [`${d.type}${d.quantity > 1 ? ` ×${d.quantity}` : ''}: ${d.status}${d.implied ? ' (from task status, not tracked yet)' : ''}`];
  if (d.assignee) parts.push(`Assignee: ${d.assignee}`);
  if (d.startedAt) parts.push(`Started ${formatDate(d.startedAt)}`);
  if (d.mockupAt) parts.push(`Mock-up ${formatDate(d.mockupAt)}`);
  if (d.reviewSentAt) parts.push(`Sent for review ${formatDate(d.reviewSentAt)}`);
  if (d.completedAt) parts.push(`Completed ${formatDate(d.completedAt)}`);
  return parts.join('\n');
}

export function DeliverableChip({ d, size = 'sm', className }: { d: EffectiveDeliverable; size?: 'xs' | 'sm'; className?: string }) {
  const Icon = DELIVERABLE_ICON[d.status];
  const tone = DELIVERABLE_TONE[d.status];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md font-medium',
        size === 'xs' ? 'h-[18px] px-1 text-[10px]' : 'h-6 px-1.5 text-[11px]',
        TONE_CLASSES[tone],
        d.implied && 'border border-dashed border-line-strong bg-transparent',
        className,
      )}
    >
      <Icon className={size === 'xs' ? 'h-2.5 w-2.5' : 'h-3 w-3'} aria-hidden />
      <span className="font-semibold">{d.type}</span>
      {d.quantity > 1 && <span className="tnum opacity-75">×{d.quantity}</span>}
      <span className="opacity-90">· {DELIVERABLE_SHORT[d.status]}</span>
    </span>
  );
}

/** Larger status-only control (the row already names the deliverable): icon, status, chevron. */
export function DeliverableStatusPill({ d, className }: { d: EffectiveDeliverable; className?: string }) {
  const Icon = DELIVERABLE_ICON[d.status];
  return (
    <span
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-medium',
        TONE_CLASSES[DELIVERABLE_TONE[d.status]],
        d.implied && 'border border-dashed border-line-strong bg-transparent',
        className,
      )}
      title={tooltip(d)}
    >
      <Icon className="h-4 w-4" aria-hidden />
      {d.status}
      <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
    </span>
  );
}

/**
 * Chip row shown under the product name in cards, list rows and board cards. Clicking a chip
 * opens the quick editor (when allowed); it never opens the task behind it.
 */
export function DeliverableChips({ task, size = 'sm', max, className, nowrap }: { task: Task; size?: 'xs' | 'sm'; max?: number; className?: string; nowrap?: boolean }) {
  const list = taskDeliverables(task);
  if (!list.length) return null;
  const shown = max ? list.slice(0, max) : list;
  const more = list.length - shown.length;
  const p = deliverableProgress(task);
  // Phones: chips are read-only labels (too small to tap reliably); tapping the card opens the
  // task, whose Deliverables tab has full-size edit controls.
  const phone = useBreakpoint() === 'phone';
  if (phone)
    return (
      <ChipRow nowrap={nowrap} arrows={false} className={className} label={`Deliverables: ${p.done} of ${p.total} completed`}>
        {shown.map((d) => (
          <span role="listitem" key={d.key} title={tooltip(d)}>
            <DeliverableChip d={d} size={size} />
          </span>
        ))}
        {more > 0 && <span className="text-[11px] font-medium text-fg-subtle">+{more}</span>}
      </ChipRow>
    );
  return (
    <ChipRow
      nowrap={nowrap}
      arrows
      className={className}
      label={`Deliverables: ${p.done} of ${p.total} completed`}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {shown.map((d) => (
        <span role="listitem" key={d.key}>
          <DeliverablePopover task={task} dkey={d.key}>
            <button type="button" title={tooltip(d)} aria-label={`${d.type}: ${d.status}. Edit`} className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
              <DeliverableChip d={d} size={size} />
            </button>
          </DeliverablePopover>
        </span>
      ))}
      {more > 0 && <span className="text-[11px] font-medium text-fg-subtle">+{more}</span>}
    </ChipRow>
  );
}

/**
 * A row of chips. Wrapping by default; with `nowrap` it scrolls left/right (trackpad, Shift +
 * wheel, touch swipe, keyboard focus) with fading edges and ‹ › buttons when there is more.
 */
function ChipRow({
  nowrap,
  arrows,
  className,
  label,
  children,
  ...handlers
}: {
  nowrap?: boolean;
  arrows: boolean;
  className?: string;
  label: string;
  children: React.ReactNode;
} & Pick<React.HTMLAttributes<HTMLDivElement>, 'onClick' | 'onPointerDown' | 'onKeyDown'>) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!nowrap || !el) return;
    const update = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdge((e) => (e.left === left && e.right === right ? e : { left, right }));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [nowrap, children]);

  if (!nowrap)
    return (
      <div className={cn('flex min-w-0 flex-wrap items-center gap-1', className)} role="list" aria-label={label} {...handlers}>
        {children}
      </div>
    );

  const fade = 24;
  const mask = `linear-gradient(to right, ${edge.left ? 'transparent' : '#000'} 0, #000 ${edge.left ? fade : 0}px, #000 calc(100% - ${edge.right ? fade : 0}px), ${edge.right ? 'transparent' : '#000'} 100%)`;
  const scroll = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * Math.max(120, ref.current.clientWidth * 0.7), behavior: 'smooth' });
  const btn = 'absolute top-1/2 z-[1] grid h-5 w-5 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-fg-muted shadow-sm hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';
  return (
    <div className={cn('relative min-w-0', className)} {...handlers} data-testid="chip-row">
      <div
        ref={ref}
        className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain scroll-smooth scrollbar-none"
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        role="list"
        aria-label={label}
      >
        {children}
      </div>
      {arrows && edge.left && (
        <button type="button" className={cn(btn, 'left-0')} aria-label="Scroll deliverables left" onClick={() => scroll(-1)}>
          <ChevronLeft className="h-3 w-3" aria-hidden />
        </button>
      )}
      {arrows && edge.right && (
        <button type="button" className={cn(btn, 'right-0')} aria-label="Scroll deliverables right" onClick={() => scroll(1)}>
          <ChevronRight className="h-3 w-3" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function ProgressText({ task, className }: { task: Task; className?: string }) {
  const p = deliverableProgress(task);
  if (!p.total) return null;
  return (
    <span className={cn('tnum text-[11px] font-medium text-fg-muted', className)} title={`${p.quantityDone} of ${p.quantity} documents`}>
      {p.done} of {p.total} done
    </span>
  );
}

export function DeliverablePopover({ task, dkey, children }: { task: Task; dkey: DocKey; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-[min(92vw,340px)] p-0" onClick={(e) => e.stopPropagation()}>
        {open && <DeliverableEditor appId={task.appId} dkey={dkey} onDone={() => setOpen(false)} />}
      </PopoverContent>
    </Popover>
  );
}

/** Quick actions + "Correct" form + per-deliverable history. Reads the live task from the store. */
export function DeliverableEditor({ appId, dkey, onDone, inline }: { appId: string; dkey: DocKey; onDone?: () => void; inline?: boolean }) {
  const task = useApp((s) => s.tasks[appId]);
  const user = useApp((s) => s.user);
  const setDeliverable = useApp((s) => s.setDeliverable);
  const [mode, setMode] = useState<'quick' | 'correct' | 'history'>('quick');
  if (!task) return null;
  const d = effectiveDeliverable(task, dkey);
  const editable = canEditDeliverable(user, task, dkey);
  const reassign = canReassignDeliverable(user, task);
  const Icon = DELIVERABLE_ICON[d.status];

  const act = (a: DeliverableAction) => {
    const next = applyDeliverableAction(d, a, todayISO(), user!, new Date().toISOString());
    const r = setDeliverable(appId, dkey, next, `${d.type}: ${DELIVERABLE_ACTION_LABEL[a]}`);
    if (!r.ok) return toast.error(r.reason);
    toast.saved(`${d.type} → ${next.status}`, { body: task.productName });
    onDone?.();
  };

  return (
    <div className={cn('text-sm', inline ? '' : 'p-3')}>
      <div className="flex items-start gap-2">
        <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', TONE_CLASSES[DELIVERABLE_TONE[d.status]])}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-fg">
            {d.type}
            {d.quantity > 0 && <span className="tnum font-normal text-fg-muted"> · qty {d.quantity}</span>}
          </p>
          <p className="text-xs text-fg-muted">
            {d.status}
            {d.implied ? ' · implied from the task (not tracked yet)' : ''}
            {d.assignee ? ` · ${d.assignee}` : ''}
          </p>
        </div>
      </div>

      {d.cell && (
        <p className="mt-2 text-[11px] text-fg-subtle">
          Imported from cell {d.cell}
          {d.colorRaw ? ` · fill #${d.colorRaw}` : ''}
        </p>
      )}

      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
        {(
          [
            ['Started', d.startedAt],
            ['Mock-up', d.mockupAt],
            ['Review sent', d.reviewSentAt],
            ['Review back', d.reviewBackAt],
            ['Completed', d.completedAt],
          ] as const
        )
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-fg-subtle">{k}</dt>
              <dd className="tnum text-right font-medium">{formatDate(v!)}</dd>
            </div>
          ))}
      </dl>
      {d.updatedAt && (
        <p className="mt-1 text-[11px] text-fg-subtle">
          Last changed {formatDateTime(d.updatedAt)}
          {d.updatedBy ? ` by ${d.updatedBy}` : ''}
        </p>
      )}
      {d.note && <p className="mt-2 rounded-lg bg-surface-2 p-2 text-xs text-fg-muted">{d.note}</p>}

      {!editable ? (
        <p className="mt-3 rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-fg-muted">View only — {task.assignee ? `assigned to ${task.assignee}` : 'unassigned'}.</p>
      ) : mode === 'quick' ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {availableActions(d.status).map((a) => {
            const AIcon = ACTION_ICON[a];
            return (
              <Button key={a} size="sm" variant={a === 'complete' ? 'primary' : 'outline'} onClick={() => act(a)} className="coarse-tap">
                <AIcon className="h-3.5 w-3.5" /> {DELIVERABLE_ACTION_LABEL[a]}
              </Button>
            );
          })}
          <Button size="sm" variant="ghost" onClick={() => setMode('correct')} className="coarse-tap">
            <Wrench className="h-3.5 w-3.5" /> Correct
          </Button>
        </div>
      ) : mode === 'correct' ? (
        <CorrectForm
          d={d}
          canReassign={reassign}
          onCancel={() => setMode('quick')}
          onSave={(next, untrack) => {
            const r = setDeliverable(appId, dkey, untrack ? undefined : next, `${d.type} corrected`);
            if (!r.ok) return toast.error(r.reason);
            toast.saved(untrack ? `${d.type}: tracking removed` : `${d.type} corrected`, { body: 'Recorded in the activity log' });
            onDone?.();
          }}
        />
      ) : null}

      <div className="mt-3 border-t border-line pt-2">
        <button className="flex items-center gap-1 text-xs font-medium text-fg-muted hover:text-fg" onClick={() => setMode(mode === 'history' ? 'quick' : 'history')}>
          <History className="h-3.5 w-3.5" /> {mode === 'history' ? 'Hide history' : 'History'}
        </button>
        {mode === 'history' && <DeliverableHistory task={task} dkey={dkey} />}
      </div>
    </div>
  );
}

function DeliverableHistory({ task, dkey }: { task: Task; dkey: DocKey }) {
  const h = deliverableHistory(task, dkey);
  if (!h.length) return <p className="mt-1.5 text-xs text-fg-subtle">No changes recorded yet.</p>;
  return (
    <ol className="mt-1.5 max-h-40 space-y-1 overflow-y-auto text-xs scrollbar-thin">
      {[...h].reverse().map((e, i) => (
        <li key={i} className="text-fg-muted">
          <span className="font-medium text-fg">{e.by}</span> · {formatDateTime(e.at)}
          <br />
          {e.field.startsWith('docs.') ? `quantity ${String(e.from ?? 0)} → ${String(e.to ?? 0)}` : describeDeliverableChange(e.from, e.to)}
        </li>
      ))}
    </ol>
  );
}

function CorrectForm({ d, canReassign, onCancel, onSave }: { d: EffectiveDeliverable; canReassign: boolean; onCancel: () => void; onSave: (next: Deliverable, untrack: boolean) => void }) {
  const [v, setV] = useState<Deliverable>(() => stripEffective({ ...d, assignee: d.implied ? undefined : d.assignee }));
  const set = <K extends keyof Deliverable>(k: K, val: Deliverable[K]) => setV((x) => ({ ...x, [k]: val || undefined }));
  const date = (k: 'startedAt' | 'mockupAt' | 'reviewSentAt' | 'reviewBackAt' | 'completedAt', label: string) => (
    <div>
      <Label htmlFor={`dl-${k}`} className="text-xs">
        {label}
      </Label>
      <Input id={`dl-${k}`} type="date" value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)} className="h-9 text-xs" />
    </div>
  );
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(v, false);
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label htmlFor="dl-status" className="text-xs">
            Status
          </Label>
          <Select id="dl-status" value={v.status} onChange={(e) => set('status', e.target.value as DeliverableStatus)} className="h-9 text-xs">
            {DELIVERABLE_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="dl-assignee" className="text-xs">
            Assignee
          </Label>
          <Select id="dl-assignee" value={v.assignee ?? ''} disabled={!canReassign} onChange={(e) => set('assignee', e.target.value as Member)} className="h-9 text-xs">
            <option value="">Task's labeling person</option>
            {MEMBERS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        </div>
        {date('startedAt', 'Started')}
        {date('mockupAt', 'Mock-up')}
        {date('reviewSentAt', 'Review sent')}
        {date('reviewBackAt', 'Review back')}
        {date('completedAt', 'Completed')}
      </div>
      <div>
        <Label htmlFor="dl-note" className="text-xs">
          Comment
        </Label>
        <Textarea id="dl-note" rows={2} value={v.note ?? ''} onChange={(e) => set('note', e.target.value)} className="text-xs" />
      </div>
      <p className="text-[11px] text-fg-subtle">Leave dates empty when unknown — nothing is filled in automatically.</p>
      <div className="flex flex-wrap gap-1.5">
        <Button type="submit" size="sm" variant="primary">
          Save correction
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        {!d.implied && (
          <Button size="sm" variant="ghost" className="ml-auto text-danger" onClick={() => onSave(v, true)}>
            Stop tracking
          </Button>
        )}
      </div>
    </form>
  );
}
