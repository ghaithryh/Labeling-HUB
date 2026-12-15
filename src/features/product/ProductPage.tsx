import { useEffect, useRef, useState } from 'react';
import { fmtValue } from '@/lib/format';
import * as Tabs from '@radix-ui/react-tabs';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Braces,
  ChevronLeft,
  ClipboardCopy,
  Eye,
  Link2,
  Minus,
  Pencil,
  Plus,
  QrCode,
  Send,
  Trash2,
  UserRoundPen,
  X,
  Accessibility,
  PackageOpen,
  TriangleAlert,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp } from '@/store';
import { CMC_AMBIGUITY_MESSAGE } from '@/domain/lifecycle';
import { deliverableProgress, describeDeliverableChange, effectiveDeliverable } from '@/domain/deliverables';
import { DeliverableChips, DeliverablePopover, DeliverableStatusPill } from '@/components/deliverables';
import { useDerivedMap } from '@/store/derived';
import { useUI } from '@/store/ui';
import { Avatar } from '@/components/Avatar';
import { CountryChips, StagePill, STATUS_TONE } from '@/components/task-bits';
import { Button, Pill, Select, Textarea, EmptyState } from '@/components/ui/primitives';
import { Tooltip } from '@/components/ui/overlays';
import { toast } from '@/components/ui/toast';
import { canEditTask, isSupervisor, viewOnlyReason } from '@/domain/permissions';
import { reviewItem } from '@/domain/review';
import { CheckCheck, ClipboardCheck } from 'lucide-react';
import { fieldLabel } from '@/domain/changes';
import { formatDate, localTimeLabel, relativeDays, todayISO } from '@/domain/dates';
import { DOC_KEYS, DOC_LABELS, MEMBERS, STATUSES, type HistoryEntry, type Status, type Task } from '@/domain/types';
import { closeTask, openTask, taskLink } from '@/app/router';
import { copyText } from '@/lib/share';
import { columnLabel } from '@/data/columns';
import { Workflow } from './Workflow';
import { actions, taskSummary } from './taskActions';

function KeyDate({ label, value, onChange, editable, emphasis, hint }: { label: string; value?: string; onChange: (v: string | undefined) => void; editable: boolean; emphasis?: 'danger' | 'warn'; hint?: React.ReactNode }) {
  return (
    <div className={cn('min-w-0 rounded-xl border p-2.5', emphasis === 'danger' ? 'border-danger/30 bg-danger-bg/50' : emphasis === 'warn' ? 'border-st-orange/40 bg-st-orange-bg/50' : 'border-line bg-surface')}>
      <div className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{label}</div>
      {editable ? (
        <input
          type="date"
          aria-label={label}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || undefined)}
          className="tnum mt-0.5 w-full min-w-0 bg-transparent text-sm font-semibold text-fg focus:outline-none"
        />
      ) : (
        <div className="tnum mt-1 text-sm font-semibold text-fg">{value ? formatDate(value) : '—'}</div>
      )}
      {hint && <div className="mt-0.5 truncate text-[11px] font-medium">{hint}</div>}
    </div>
  );
}

function DocsTab({ task, editable }: { task: Task; editable: boolean }) {
  const total = DOC_KEYS.reduce((s, k) => s + task.docs[k], 0);
  const p = deliverableProgress(task);
  const set = (k: (typeof DOC_KEYS)[number], v: number) => actions.update(task, [{ field: `docs.${k}`, value: Math.max(0, v) }], `${DOC_LABELS[k]} → ${Math.max(0, v)}`);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 rounded-xl bg-surface-2 p-4">
        <div>
          <div className="text-xs font-medium text-fg-muted">Deliverables completed</div>
          <motion.div key={`${p.done}/${p.total}`} initial={{ scale: 1.1, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} className="tnum text-3xl font-semibold text-fg">
            {p.done} <span className="text-lg font-medium text-fg-muted">of {p.total}</span>
          </motion.div>
          <p className="mt-0.5 text-[11px] text-fg-subtle">Progress never completes the task on its own.</p>
        </div>
        <div className="text-right text-xs text-fg-muted">
          <div className="tnum text-sm font-semibold text-fg">{total} documents</div>
          {DOC_KEYS.filter((k) => task.docs[k])
            .map((k) => `${task.docs[k]} ${DOC_LABELS[k]}`)
            .join(' · ') || 'None yet'}
        </div>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {DOC_KEYS.map((k) => {
          const raw = task.raw?.[`docs.${k}`];
          const applies = task.docs[k] > 0 || !!task.dl?.[k];
          const dv = effectiveDeliverable(task, k);
          return (
            <li key={k} className="flex items-center justify-between gap-3 px-3 py-2.5" data-testid={`deliverable-row-${k}`}>
              {/* Left: name and quantity. Right: this deliverable's status. */}
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-medium text-fg">{DOC_LABELS[k]}</span>
                  {raw !== undefined && <span className="text-[11px] text-fg-muted">Excel: “{String(raw)}”</span>}
                </div>
                <div className="mt-1 flex items-center gap-1">
                  <Button size="icon" variant="outline" className="h-11 w-11" aria-label={`Fewer ${DOC_LABELS[k]}`} disabled={!editable || task.docs[k] === 0} onClick={() => set(k, task.docs[k] - 1)}>
                    <Minus className="h-4 w-4" />
                  </Button>
                  <span className="tnum w-10 text-center text-lg font-semibold" aria-live="polite" aria-label={`${DOC_LABELS[k]} quantity`}>
                    {task.docs[k]}
                  </span>
                  <Button size="icon" variant="outline" className="h-11 w-11" aria-label={`More ${DOC_LABELS[k]}`} disabled={!editable} onClick={() => set(k, task.docs[k] + 1)}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="shrink-0 text-right">
                {applies ? (
                  <DeliverablePopover task={task} dkey={k}>
                    <button type="button" aria-label={`${DOC_LABELS[k]}: ${dv.status}. Edit status`} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                      <DeliverableStatusPill d={dv} />
                    </button>
                  </DeliverablePopover>
                ) : (
                  <span className="text-xs text-fg-subtle">Not part of this task</span>
                )}
                {applies && dv.assignee && <div className="mt-1 text-[11px] text-fg-muted">{dv.assignee}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NotesTab({ task, editable }: { task: Task; editable: boolean }) {
  const user = useApp((s) => s.user);
  const [text, setText] = useState('');
  const [notes, setNotes] = useState(task.notes ?? '');
  const [comments, setComments] = useState(task.comments ?? '');
  useEffect(() => {
    setNotes(task.notes ?? '');
    setComments(task.comments ?? '');
  }, [task.appId, task.notes, task.comments]);
  const send = () => {
    if (actions.note(task, text)) setText('');
  };
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">Thread</h3>
        {task.thread.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-fg-muted">No notes yet. Add the first update for the team.</p>
        ) : (
          <ol className="space-y-3">
            {task.thread.map((n) => (
              <li key={n.id} className="flex gap-2.5">
                <Avatar name={n.by} size="sm" />
                <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm bg-surface-2 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-fg-muted">
                    <span className="font-semibold text-fg">{n.by}</span>
                    <span className="tnum">{localTimeLabel(n.at)}</span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-fg">{n.text}</p>
                  {editable && n.by === user && (
                    <button className="mt-1 text-[11px] text-fg-subtle hover:text-danger" onClick={() => useApp.getState().deleteNote(task.appId, n.id)}>
                      Delete
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
        {editable && (
          <div className="mt-3 flex items-end gap-2">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write an update… (Ctrl+Enter to post)"
              className="min-h-[44px]"
              rows={2}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send();
              }}
              aria-label="New note"
            />
            <Button variant="primary" size="icon" className="h-11 w-11 shrink-0" onClick={send} disabled={!text.trim()} aria-label="Post note">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        )}
      </section>
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">From the Excel plan</h3>
        <label className="mb-1 block text-xs font-medium text-fg-muted">Notes</label>
        <Textarea value={notes} disabled={!editable} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (task.notes ?? '') && actions.update(task, [{ field: 'notes', value: notes || undefined }], 'Notes saved')} rows={2} />
        <label className="mb-1 mt-3 block text-xs font-medium text-fg-muted">Comments</label>
        <Textarea
          value={comments}
          disabled={!editable}
          onChange={(e) => setComments(e.target.value)}
          onBlur={() => comments !== (task.comments ?? '') && actions.update(task, [{ field: 'comments', value: comments || undefined }], 'Comments saved')}
          rows={3}
        />
        <label className="mb-1 mt-3 block text-xs font-medium text-fg-muted">Adds on / DL</label>
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-fg">{task.addsOn || '—'}</p>
      </section>
    </div>
  );
}

function ActivityTab({ task }: { task: Task }) {
  const items: HistoryEntry[] = [...task.history].reverse();
  if (!items.length) return <EmptyState icon={<Eye className="h-5 w-5" />} title="No changes recorded yet" body="Every change records who, when, the field, the old and the new value." />;
  return (
    <ol className="relative space-y-3 border-l border-line pl-4">
      {items.map((h, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-brand-500" aria-hidden />
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
            <span className="font-semibold text-fg">{h.by}</span>
            <span className="tnum">{localTimeLabel(h.at)}</span>
          </div>
          <p className="mt-0.5 text-sm text-fg">
            <span className="font-medium">{fieldLabel(h.field)}</span>
            {h.field === 'created' ? null : h.field === 'thread' ? (
              <span className="text-fg-muted"> — {fmtValue(h.to)}</span>
            ) : h.field.startsWith('dl.') ? (
              <span className="text-fg-muted">: {describeDeliverableChange(h.from, h.to)}</span>
            ) : (
              <>
                : <span className="text-fg-muted line-through decoration-fg-subtle/60">{fmtValue(h.from)}</span> → <span className="font-medium">{fmtValue(h.to)}</span>
              </>
            )}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function ProductPage({ appId, onClose, variant }: { appId: string; onClose: () => void; variant: 'docked' | 'drawer' | 'full' }) {
  const task = useApp((s) => s.tasks[appId]);
  const user = useApp((s) => s.user);
  const presentation = useApp((s) => s.presentation);
  const { map } = useDerivedMap();
  const navList = useUI((s) => s.navList);
  const reduce = useReducedMotion();
  const [tab, setTab] = useState('workflow');
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [appId]);

  if (!task) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <EmptyState title="Task not found" body="It may have been deleted, or this link belongs to a plan that isn't loaded on this device." action={<Button onClick={onClose}>Close</Button>} />
      </div>
    );
  }
  const d = map.get(appId)!;
  const dlp = deliverableProgress(task);
  const editable = canEditTask(user, task) && !presentation;
  const sup = isSupervisor(user) && !presentation;
  const reviewNow = sup ? reviewItem(task, todayISO()) : null;
  const reason = viewOnlyReason(user, task);
  const idx = navList.indexOf(appId);
  const prev = idx > 0 ? navList[idx - 1] : undefined;
  const next = idx >= 0 && idx < navList.length - 1 ? navList[idx + 1] : undefined;
  const go = (id?: string) => id && openTask(id, { replace: true });
  const rawFields = Object.entries(task.raw ?? {}).filter(([k]) => !k.startsWith('m.') && !k.startsWith('docs.'));

  const setDate = (field: string, v?: string) => actions.update(task, [{ field, value: v }], `${fieldLabel(field)} ${v ? `→ ${formatDate(v)}` : 'cleared'}`);

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface" data-tour="product">
      {/* Header */}
      <div className="shrink-0 border-b border-line px-4 pb-3 pt-3 sm:px-5">
        <div className="mb-2 flex items-center gap-1">
          {variant === 'full' ? (
            <Button variant="ghost" size="icon" className="-ml-2" onClick={onClose} aria-label="Back">
              <ChevronLeft className="h-6 w-6" />
            </Button>
          ) : null}
          <span className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
            {task.sourceRow ? `Excel row ${task.sourceRow}` : 'New task'} · {task.appId}
          </span>
          <div className="flex-1" />
          <Tooltip content="Copy link to this task">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy link"
              onClick={async () => {
                await copyText(taskLink(task.appId));
                toast.success('Link copied', { body: 'Works for colleagues who have the same plan loaded.' });
              }}
            >
              <Link2 className="h-4 w-4" />
            </Button>
          </Tooltip>
          {variant !== 'full' && (
            <Tooltip content="Close (Esc)">
              <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close product page">
                <X className="h-4 w-4" />
              </Button>
            </Tooltip>
          )}
        </div>
        <h2 className="text-xl font-semibold leading-tight tracking-tight text-fg sm:text-[22px]">{task.productName}</h2>
        <DeliverableChips task={task} nowrap className="mt-2" />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <CountryChips countries={task.countries} max={6} />
          <span className="text-xs text-fg-muted">· {task.submissionType || '—'}</span>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <StagePill stage={d.stage} />
          {d.overdue && <Pill tone="danger">Overdue {d.daysLeft != null && `· ${-d.daysLeft}d`}</Pill>}
          {d.dueSoon && <Pill tone="orange">Due soon</Pill>}
          {d.planned && (
            <Pill tone="slate" title="Not active work until CMC is received: excluded from workload, labeling SLA and performance.">
              <PackageOpen className="h-3 w-3" /> Planned · awaiting CMC
            </Pill>
          )}
          {d.planningRisk && <Pill tone="orange">{d.planningRisk === 'deadline-passed' ? 'Planning risk · deadline passed' : 'Planning risk · deadline near'}</Pill>}
          {task.braille === 'Yes' && (
            <Pill tone="neutral">
              <Accessibility className="h-3 w-3" /> Braille
            </Pill>
          )}
          {task.qrCode === 'Yes' && (
            <Pill tone="neutral">
              <QrCode className="h-3 w-3" /> QR
            </Pill>
          )}
          {task.archived === 'Yes' && (
            <Pill tone="neutral">
              <Archive className="h-3 w-3" /> Archived
            </Pill>
          )}
          {task.priority && <Pill tone="coral">Priority {task.priority}</Pill>}
          {d.pendingWith && !d.finished && <span className="text-xs text-fg-muted">Pending with <strong className="font-semibold text-fg">{d.pendingWith}</strong></span>}
        </div>
        {sup && reviewNow && (
          <div role="note" data-testid="review-banner" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-st-pink-bg px-3 py-2 text-xs font-medium text-st-pink-fg ring-1 ring-inset ring-st-pink/30">
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              <strong className="font-semibold">Waiting for your second review</strong>
              {reviewNow.sentOn ? ` · sent ${formatDate(reviewNow.sentOn)} (${reviewNow.days} working days)` : ''}
              {reviewNow.deliverables.length ? ` · ${reviewNow.deliverables.map((x) => x.type).join(', ')}` : ''}
            </span>
            <Button size="sm" variant="primary" onClick={() => actions.reviewDone(task)}>
              <CheckCheck className="h-4 w-4" /> Review done — today
            </Button>
          </div>
        )}
        {d.cmcFlag && (
          <div role="note" className="mt-3 flex items-start gap-2 rounded-xl bg-st-orange-bg px-3 py-2 text-xs font-medium text-st-orange-fg ring-1 ring-inset ring-st-orange/30">
            <TriangleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold">CMC needs supervisor check.</strong> {CMC_AMBIGUITY_MESSAGE[d.cmcFlag]}
            </span>
          </div>
        )}
        {reason && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs font-medium text-fg-muted ring-1 ring-line">
            <Eye className="h-4 w-4" /> {reason}
          </div>
        )}
      </div>

      <motion.div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-thin"
        drag={variant === 'full' && !reduce ? 'x' : false}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.18}
        dragDirectionLock
        onDragEnd={(_, info) => {
          if (info.offset.x < -90 && next) go(next);
          else if (info.offset.x > 90 && prev) go(prev);
        }}
      >
        {/* Meta + status */}
        <div className="grid gap-3 px-4 pt-4 sm:px-5">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Labeling person</div>
              <div className="mt-1 flex items-center gap-2">
                <Avatar name={task.assignee} size="sm" />
                {sup ? (
                  <Select
                    aria-label="Reassign"
                    className="h-8"
                    value={task.assignee ?? ''}
                    onChange={(e) => actions.update(task, [{ field: 'assignee', value: e.target.value || undefined }], `Reassigned to ${e.target.value || 'nobody'}`)}
                  >
                    <option value="">Unassigned</option>
                    {MEMBERS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </Select>
                ) : (
                  <span className="truncate font-medium">{task.assignee ?? (task.raw?.assignee ? `“${String(task.raw.assignee)}”` : '—')}</span>
                )}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">Status</div>
              <Select
                aria-label="Status"
                value={task.status}
                disabled={!editable}
                onChange={(e) => actions.status(task, e.target.value as Status)}
                className={cn('mt-1 h-9 font-semibold', `pill-${STATUS_TONE[task.status]}`)}
              >
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">RA person</div>
              <div className="mt-1 truncate font-medium">{task.raPerson ?? '—'}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">RA division</div>
              <div className="mt-1 truncate font-medium">{task.raDivision ?? (task.raw?.raDivision ? `“${String(task.raw.raDivision)}”` : '—')}</div>
            </div>
          </div>

          {/* Key dates */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <KeyDate label="Request" value={task.requestDate} editable={editable} onChange={(v) => setDate('requestDate', v)} />
            <KeyDate
              label="Deadline"
              value={task.deadline}
              editable={editable}
              onChange={(v) => setDate('deadline', v)}
              emphasis={d.overdue ? 'danger' : d.dueSoon ? 'warn' : undefined}
              hint={
                d.daysLeft != null && !d.finished ? (
                  <span className={d.overdue ? 'text-danger-fg' : d.dueSoon ? 'text-st-orange-fg' : 'text-fg-muted'}>{d.overdue ? `${-d.daysLeft} days overdue` : relativeDays(d.daysLeft)}</span>
                ) : undefined
              }
            />
            <KeyDate label="Actual (target)" value={task.actualDate} editable={editable} onChange={(v) => setDate('actualDate', v)} />
            <KeyDate label="Completion" value={task.completionDate} editable={editable} onChange={(v) => setDate('completionDate', v)} />
          </div>

          {rawFields.length > 0 && (
            <div className="rounded-xl border border-st-orange/40 bg-st-orange-bg/40 px-3 py-2 text-xs text-st-orange-fg">
              <div className="flex items-center gap-1.5 font-semibold">
                <Braces className="h-3.5 w-3.5" /> Kept exactly as in Excel
              </div>
              <ul className="mt-1 space-y-0.5">
                {rawFields.map(([k, v]) => (
                  <li key={k}>
                    {k.startsWith('col:') ? k.slice(4) : k.startsWith('fill.') ? `${columnLabel(k.slice(5))} cell colour` : columnLabel(k)}: “{k.startsWith('fill.') ? `#${String(v)}` : String(v)}”
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <Tabs.Root value={tab} onValueChange={setTab} className="mt-4">
          <Tabs.List className="scrollbar-none sticky top-0 z-10 flex gap-1 overflow-x-auto border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-5" aria-label="Product sections">
            {[
              ['workflow', 'Workflow'],
              ['docs', `Deliverables · ${dlp.done}/${dlp.total}`],
              ['notes', `Notes${task.thread.length ? ` · ${task.thread.length}` : ''}`],
              ['activity', 'Activity'],
            ].map(([v, label]) => (
              <Tabs.Trigger
                key={v}
                value={v}
                className="relative h-11 shrink-0 whitespace-nowrap px-3 text-sm font-medium text-fg-muted transition-colors hover:text-fg data-[state=active]:text-fg data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:rounded-full data-[state=active]:after:bg-brand-500"
              >
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <div className="px-4 py-4 sm:px-5">
            <Tabs.Content value="workflow" className="focus:outline-none">
              <Workflow task={task} editable={editable} />
            </Tabs.Content>
            <Tabs.Content value="docs" className="focus:outline-none">
              <DocsTab task={task} editable={editable} />
            </Tabs.Content>
            <Tabs.Content value="notes" className="focus:outline-none">
              <NotesTab task={task} editable={editable} />
            </Tabs.Content>
            <Tabs.Content value="activity" className="focus:outline-none">
              <ActivityTab task={task} />
            </Tabs.Content>
          </div>
        </Tabs.Root>
      </motion.div>

      {/* Footer */}
      <div className="flex shrink-0 items-center gap-1.5 border-t border-line bg-surface-2/60 px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-4">
        <Tooltip content="Previous task (←)">
          <Button variant="outline" size="icon" aria-label="Previous task" disabled={!prev} onClick={() => go(prev)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Tooltip>
        <Tooltip content="Next task (→)">
          <Button variant="outline" size="icon" aria-label="Next task" disabled={!next} onClick={() => go(next)}>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Tooltip>
        {idx >= 0 && <span className="tnum hidden px-1 text-xs text-fg-subtle xs:inline">{idx + 1} / {navList.length}</span>}
        <div className="flex-1" />
        <Button
          variant="outline"
          size="sm"
          className="h-10"
          onClick={async () => {
            await copyText(taskSummary(task));
            toast.success('Summary copied', { body: 'Paste it into an email or Teams.' });
          }}
        >
          <ClipboardCopy className="h-4 w-4" /> <span className="hidden xs:inline">Copy summary</span>
        </Button>
        {sup && (
          <>
            <Tooltip content="Edit all details">
              <Button variant="outline" size="icon" aria-label="Edit details" onClick={() => useUI.getState().set({ newTaskOpen: true, newTaskPreset: { appId: task.appId } })}>
                <Pencil className="h-4 w-4" />
              </Button>
            </Tooltip>
            <Tooltip content="Reassign">
              <Button variant="outline" size="icon" aria-label="Reassign" onClick={() => useUI.getState().set({ reassignFor: [task.appId] })}>
                <UserRoundPen className="h-4 w-4" />
              </Button>
            </Tooltip>
            <Tooltip content="Delete task">
              <Button
                variant="outline"
                size="icon"
                aria-label="Delete task"
                className="text-danger hover:bg-danger-bg"
                onClick={() => {
                  if (!window.confirm(`Delete “${task.productName}”? You can undo right after.`)) return;
                  const r = useApp.getState().deleteTask(task.appId);
                  if (r.ok) {
                    toast.saved('Task deleted');
                    closeTask();
                  } else toast.error(r.reason);
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </Tooltip>
          </>
        )}
      </div>
    </div>
  );
}
