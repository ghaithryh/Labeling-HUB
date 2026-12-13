import { useMemo, useRef, useState } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { ArrowRight, ChevronDown, GripVertical, Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp, usePrefs, stepChanges } from '@/store';
import { useDerivedMap, useTaskList, type Derived } from '@/store/derived';
import { useBreakpoint } from '@/lib/useMedia';
import { openTask } from '@/app/router';
import { BOARD_COLUMNS, BOARD_COLUMN_INDEX, boardColumnOf, STAGE_TONE, stepsToClear, stepsToReach, type BoardColumn } from '@/domain/stage';
import { canEditTask, isSupervisor } from '@/domain/permissions';
import { todayISO, formatDate } from '@/domain/dates';
import { MILESTONE_LABELS, type MilestoneKey, type Task } from '@/domain/types';
import type { FieldChange } from '@/domain/changes';
import { Avatar } from '@/components/Avatar';
import { CountryChips, DeadlineChip } from '@/components/task-bits';
import { DeliverableChips, ProgressText } from '@/components/deliverables';
import { Button, Checkbox, Segmented, toneDot } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/overlays';
import { toast } from '@/components/ui/toast';

const COLUMN_HINT: Record<BoardColumn, string> = {
  'Awaiting CMC': 'Planned · not active until CMC is received',
  'Ready to prepare': 'Labeling to request mockup',
  'Awaiting design': 'Pending with Design',
  'Ready for review': 'Labeling to send to SR / PV',
  'In review': 'Pending with SR / PV',
  'Review done': 'Labeling to send for upload',
  'Awaiting upload': 'Pending with Design',
  Completed: 'Uploaded',
  Parked: 'Dropped · On hold · Already fulfilled',
};

const COLUMN_TONE: Record<BoardColumn, keyof typeof STAGE_TONE> = {
  'Awaiting CMC': 'Awaiting CMC',
  'Ready to prepare': 'Ready to prepare',
  'Awaiting design': 'Awaiting design',
  'Ready for review': 'Ready for review',
  'In review': 'Awaiting SR',
  'Review done': 'Review done',
  'Awaiting upload': 'Awaiting upload',
  Completed: 'Completed',
  Parked: 'On hold',
};

interface Move {
  task: Task;
  target: BoardColumn;
  forward: boolean;
  steps: MilestoneKey[];
  checked: Set<MilestoneKey>;
  pvNA: boolean;
  date: string;
  parkStatus?: 'On-hold' | 'Dropped';
}

function CardBody({ t, d, showAssignee }: { t: Task; d: Derived; showAssignee: boolean }) {
  return (
    <>
      <div className="flex items-start gap-2">
        <p className="line-clamp-2 min-w-0 flex-1 text-[13px] font-semibold leading-snug text-fg">{t.productName}</p>
        {showAssignee && <Avatar name={t.assignee} size="xs" />}
      </div>
      <DeliverableChips task={t} size="xs" className="mt-1.5" />
      <CountryChips countries={t.countries} max={2} className="mt-1.5" />
      <div className="mt-2 flex items-center gap-1.5">
        <DeadlineChip deadline={t.deadline} d={d} compact />
        {d.stage.startsWith('Awaiting S') || d.stage === 'Awaiting PV' ? <span className="text-[11px] font-medium text-st-pink-fg">{d.stage.replace('Awaiting ', '')}</span> : null}
        <span className="tnum ml-auto text-[11px] font-medium text-fg-muted" title={`${d.deliverables} documents`}>
          <ProgressText task={t} />
        </span>
      </div>
    </>
  );
}

function BoardCard({ t, d, editable, showAssignee, onAdvance, isPhone }: { t: Task; d: Derived; editable: boolean; showAssignee: boolean; onAdvance: () => void; isPhone: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.appId, disabled: !editable, data: { task: t } });
  const col = boardColumnOf(d.stage);
  const canAdvance = editable && col !== 'Completed' && col !== 'Parked';
  return (
    <div
      ref={setNodeRef}
      {...(isPhone ? {} : listeners)}
      {...attributes}
      onClick={() => openTask(t.appId)}
      role="button"
      aria-roledescription={editable ? 'Draggable task' : 'Task'}
      aria-label={`${t.productName}, ${d.stage}`}
      className={cn(
        'tap group relative cursor-pointer select-none rounded-xl border bg-surface p-3 shadow-soft transition-shadow hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        d.overdue ? 'border-danger/40' : 'border-line',
        isDragging && 'opacity-30',
        !editable && 'cursor-default opacity-[0.85]',
      )}
    >
      {editable && !isPhone && <GripVertical className="absolute right-1.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle opacity-0 group-hover:opacity-60" aria-hidden />}
      <CardBody t={t} d={d} showAssignee={showAssignee} />
      {isPhone && editable && (
        <div className="mt-2.5 flex gap-2">
          <button
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            aria-label="Drag to another column"
            className="grid h-11 w-11 shrink-0 touch-none place-items-center rounded-lg border border-line text-fg-muted"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          {canAdvance && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAdvance();
              }}
              className="tap flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand-500/[0.08] text-xs font-semibold text-brand-700 dark:text-brand-300"
            >
              Move to next stage <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Column({ col, tasks, map, userCanEdit, showAssignee, onAdvance, isPhone, colRef }: { col: BoardColumn; tasks: Task[]; map: Map<string, Derived>; userCanEdit: (t: Task) => boolean; showAssignee: boolean; onAdvance: (t: Task) => void; isPhone: boolean; colRef?: (el: HTMLDivElement | null) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: col });
  const [limit, setLimit] = useState(40);
  const docs = tasks.reduce((s, t) => s + map.get(t.appId)!.deliverables, 0);
  return (
    <div ref={colRef} data-col={col} className={cn('flex shrink-0 snap-center flex-col', isPhone ? 'w-[calc(100vw-1.5rem)]' : 'w-[284px] xl:w-[300px]')}>
      <div className="mb-2 flex items-center gap-2 px-1">
        <span className={cn('h-2.5 w-2.5 rounded-full', toneDot(STAGE_TONE[COLUMN_TONE[col]]))} aria-hidden />
        <h3 className="text-sm font-semibold text-fg">{col}</h3>
        <span className="tnum rounded-full bg-surface-3 px-1.5 text-xs font-semibold text-fg-muted">{tasks.length}</span>
        <span className="tnum ml-auto text-[11px] text-fg-subtle">{docs} docs</span>
      </div>
      <p className="mb-2 px-1 text-[11px] text-fg-subtle">{COLUMN_HINT[col]}</p>
      <div
        ref={setNodeRef}
        className={cn('flex min-h-[120px] flex-1 flex-col gap-2 overflow-y-auto rounded-2xl border border-transparent bg-surface-2/70 p-2 scrollbar-thin transition-colors', isOver && 'border-brand-400 bg-brand-500/[0.06]')}
      >
        {tasks.slice(0, limit).map((t) => (
          <BoardCard key={t.appId} t={t} d={map.get(t.appId)!} editable={userCanEdit(t)} showAssignee={showAssignee} onAdvance={() => onAdvance(t)} isPhone={isPhone} />
        ))}
        {tasks.length > limit && (
          <button className="rounded-xl py-2 text-xs font-semibold text-brand-700 hover:bg-surface dark:text-brand-300" onClick={() => setLimit((l) => l + 60)}>
            Show {Math.min(60, tasks.length - limit)} more
          </button>
        )}
        {tasks.length === 0 && <p className="py-6 text-center text-xs text-fg-subtle">Drop here</p>}
      </div>
    </div>
  );
}

export function Board() {
  const user = useApp((s) => s.user)!;
  const presentation = useApp((s) => s.presentation);
  const setPrefs = useApp((s) => s.setPrefs);
  const prefs = usePrefs();
  const sup = isSupervisor(user);
  const scope = sup ? 'team' : prefs.boardScope;
  const all = useTaskList();
  const { map } = useDerivedMap();
  const bp = useBreakpoint();
  const isPhone = bp === 'phone';
  const [q, setQ] = useState('');
  const [parkedOpen, setParkedOpen] = useState(false);
  const [move, setMove] = useState<Move | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const colRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [activeTab, setActiveTab] = useState<BoardColumn>('Ready to prepare');

  const visible = useMemo(() => {
    const base = scope === 'mine' ? all.filter((t) => t.assignee === user) : all;
    if (!q.trim()) return base;
    const s = q.toLowerCase();
    return base.filter((t) => `${t.productName} ${t.countries.join(' ')} ${t.submissionType} ${t.assignee ?? ''}`.toLowerCase().includes(s));
  }, [all, scope, user, q]);

  const byCol = useMemo(() => {
    const m = new Map<BoardColumn, Task[]>();
    for (const c of [...BOARD_COLUMNS, 'Parked' as BoardColumn]) m.set(c, []);
    for (const t of visible) m.get(boardColumnOf(map.get(t.appId)!.stage))!.push(t);
    for (const [, list] of m) list.sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'));
    // Completed: most recent first
    m.get('Completed')!.sort((a, b) => (b.completionDate ?? b.m.uploaded?.date ?? '').localeCompare(a.completionDate ?? a.m.uploaded?.date ?? ''));
    return m;
  }, [visible, map]);

  const userCanEdit = (t: Task) => canEditTask(user, t) && !presentation;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const prepareMove = (t: Task, target: BoardColumn) => {
    const d = map.get(t.appId)!;
    const from = boardColumnOf(d.stage);
    if (from === target) return;
    if (target === 'Parked') {
      setMove({ task: t, target, forward: false, steps: [], checked: new Set(), pvNA: false, date: todayISO(), parkStatus: 'On-hold' });
      return;
    }
    const forward = from === 'Parked' ? true : BOARD_COLUMN_INDEX[target] > BOARD_COLUMN_INDEX[from];
    const steps = forward ? stepsToReach(t, target) : stepsToClear(t, target);
    setMove({ task: t, target, forward, steps, checked: new Set(steps), pvNA: false, date: todayISO() });
  };

  const advance = (t: Task) => {
    const col = boardColumnOf(map.get(t.appId)!.stage);
    const idx = BOARD_COLUMNS.indexOf(col);
    const next = BOARD_COLUMNS[idx + 1];
    if (next) prepareMove(t, next);
  };

  const onDragStart = (e: DragStartEvent) => setDragId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null);
    if (!e.over) return;
    const t = useApp.getState().tasks[String(e.active.id)];
    if (t) prepareMove(t, e.over.id as BoardColumn);
  };

  const confirmMove = () => {
    if (!move) return;
    const t = useApp.getState().tasks[move.task.appId];
    const st = useApp.getState();
    let changes: FieldChange[] = [];
    if (move.target === 'Parked') {
      changes = [{ field: 'status', value: move.parkStatus }];
    } else if (move.forward) {
      const keys = move.steps.filter((k) => move.checked.has(k) && !(move.pvNA && (k === 'pvSent' || k === 'pvReceived')));
      changes = stepChanges(t, keys, { date: move.date }, todayISO());
      if (move.pvNA) changes.push({ field: 'm.pvSent', value: { tag: 'NA' } }, { field: 'm.pvReceived', value: { tag: 'NA' } });
      const parkedStatuses = ['Dropped', 'On-hold', 'Already Fulfilled', 'Completed - Dropped', 'Completed - On hold'];
      if (parkedStatuses.includes(t.status) && move.target !== 'Completed') changes.push({ field: 'status', value: 'In-Process' });
    } else {
      changes = move.steps.filter((k) => move.checked.has(k)).map((k) => ({ field: `m.${k}`, value: undefined }));
      if (t.status === 'Completed' || t.status.startsWith('Completed')) changes.push({ field: 'status', value: 'In-Process' });
    }
    const r = st.updateTask(t.appId, changes, { label: `Moved to ${move.target}` });
    if (r.ok) toast.saved(`Moved to ${move.target}`, { body: t.productName });
    else toast.error(r.reason);
    setMove(null);
  };

  const dragTask = dragId ? useApp.getState().tasks[dragId] : null;
  const parked = byCol.get('Parked')!;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-3 sm:px-5">
        {!sup && (
          <Segmented
            ariaLabel="Board scope"
            value={scope}
            onChange={(v) => setPrefs(user, (p) => ({ ...p, boardScope: v }))}
            options={[
              { value: 'mine', label: 'My board' },
              { value: 'team', label: 'Team' },
            ]}
          />
        )}
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter cards…" aria-label="Filter cards" className="h-10 w-full rounded-xl border border-line bg-surface-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none" />
        </div>
        <span className="tnum hidden text-xs text-fg-muted md:inline">
          {visible.length} cards{scope === 'team' && !sup ? ' · colleagues’ cards are read-only' : ''}
        </span>
      </div>

      {isPhone && (
        <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-line bg-surface px-3 py-2 scrollbar-none" role="tablist" aria-label="Stages">
          {[...BOARD_COLUMNS, 'Parked' as BoardColumn].map((c) => (
            <button
              key={c}
              role="tab"
              aria-selected={activeTab === c}
              onClick={() => {
                setActiveTab(c);
                colRefs.current[c]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={cn('flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold', activeTab === c ? 'border-ink-800 bg-ink-800 text-white dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300' : 'border-line text-fg-muted')}
            >
              {c === 'Parked' ? 'Parked' : c}
              <span className="tnum">{byCol.get(c)!.length}</span>
            </button>
          ))}
        </div>
      )}

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)}>
        <div
          className={cn('flex min-h-0 flex-1 gap-3 overflow-x-auto px-3 py-3 scrollbar-thin sm:px-5', isPhone && 'snap-x snap-mandatory')}
          onScroll={(e) => {
            if (!isPhone) return;
            const el = e.currentTarget;
            const idx = Math.round(el.scrollLeft / (el.clientWidth - 12));
            const cols = [...BOARD_COLUMNS, 'Parked' as BoardColumn];
            if (cols[idx] && cols[idx] !== activeTab) setActiveTab(cols[idx]);
          }}
        >
          {BOARD_COLUMNS.map((c) => (
            <Column key={c} col={c} tasks={byCol.get(c)!} map={map} userCanEdit={userCanEdit} showAssignee={scope === 'team'} onAdvance={advance} isPhone={isPhone} colRef={(el) => (colRefs.current[c] = el)} />
          ))}
          {isPhone ? (
            <Column col="Parked" tasks={parked} map={map} userCanEdit={userCanEdit} showAssignee={scope === 'team'} onAdvance={advance} isPhone colRef={(el) => (colRefs.current.Parked = el)} />
          ) : (
            <div className={cn('flex shrink-0 flex-col transition-[width]', parkedOpen ? 'w-[284px]' : 'w-14')}>
              <button
                onClick={() => setParkedOpen((o) => !o)}
                aria-expanded={parkedOpen}
                className={cn('mb-2 flex items-center gap-2 rounded-xl px-1 text-sm font-semibold text-fg', !parkedOpen && 'h-full flex-col justify-start bg-surface-2/70 py-3')}
              >
                <span className={cn('h-2.5 w-2.5 rounded-full', toneDot('orange'))} />
                <span className={cn(!parkedOpen && '[writing-mode:vertical-rl]')}>Dropped · On hold</span>
                <span className="tnum rounded-full bg-surface-3 px-1.5 text-xs">{parked.length}</span>
                <ChevronDown className={cn('h-4 w-4', parkedOpen ? 'rotate-180' : '-rotate-90')} />
              </button>
              {parkedOpen && <Column col="Parked" tasks={parked} map={map} userCanEdit={userCanEdit} showAssignee={scope === 'team'} onAdvance={advance} isPhone={false} />}
              {!parkedOpen && <ParkedDrop />}
            </div>
          )}
        </div>
        <DragOverlay dropAnimation={{ duration: 180 }}>
          {dragTask ? (
            <div className="w-[270px] rotate-[2deg] rounded-xl border border-brand-400 bg-surface p-3 shadow-pop">
              <CardBody t={dragTask} d={map.get(dragTask.appId)!} showAssignee={scope === 'team'} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Sheet
        open={!!move}
        onOpenChange={(o) => !o && setMove(null)}
        side={isPhone ? 'bottom' : 'center'}
        title={move ? (move.target === 'Parked' ? 'Park this task?' : move.forward ? `Move to “${move.target}”?` : `Move back to “${move.target}”?`) : ''}
        description={move?.task.productName}
        footer={
          <>
            <Button variant="ghost" onClick={() => setMove(null)}>
              Cancel
            </Button>
            <Button variant={move && !move.forward && move.target !== 'Parked' ? 'danger' : 'primary'} onClick={confirmMove} disabled={!!move && move.target !== 'Parked' && move.steps.length > 0 && move.checked.size === 0}>
              {move?.target === 'Parked' ? 'Set status' : move?.forward ? 'Record & move' : 'Clear & move back'}
            </Button>
          </>
        }
      >
        {move && move.target === 'Parked' && (
          <div className="space-y-2">
            {(['On-hold', 'Dropped'] as const).map((s) => (
              <label key={s} className="flex h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-3">
                <input type="radio" name="park" checked={move.parkStatus === s} onChange={() => setMove({ ...move, parkStatus: s })} className="accent-[rgb(var(--brand-600))]" />
                <span className="text-sm font-medium">{s}</span>
              </label>
            ))}
          </div>
        )}
        {move && move.target !== 'Parked' && move.forward && (
          <div className="space-y-3">
            {move.steps.length === 0 ? (
              <p className="text-sm text-fg-muted">No milestones to record — the status will be updated.</p>
            ) : (
              <>
                <p className="text-sm text-fg-muted">These milestones will be recorded:</p>
                <ul className="space-y-1.5">
                  {move.steps.map((k) => {
                    const disabledPV = move.pvNA && (k === 'pvSent' || k === 'pvReceived');
                    return (
                      <li key={k} className={cn('flex h-11 items-center gap-3 rounded-xl border border-line px-3', disabledPV && 'opacity-50')}>
                        <Checkbox
                          label={MILESTONE_LABELS[k]}
                          checked={move.checked.has(k) && !disabledPV}
                          onChange={(on) => {
                            const next = new Set(move.checked);
                            if (on) next.add(k);
                            else next.delete(k);
                            setMove({ ...move, checked: next });
                          }}
                        />
                        <span className="text-sm font-medium">{MILESTONE_LABELS[k]}</span>
                      </li>
                    );
                  })}
                </ul>
                {move.steps.some((k) => k === 'pvSent' || k === 'pvReceived') && (
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox label="PV not required" checked={move.pvNA} onChange={(on) => setMove({ ...move, pvNA: on })} /> PV not required (mark NA)
                  </label>
                )}
                <label className="block text-sm">
                  <span className="mb-1 block text-xs font-medium text-fg-muted">Date</span>
                  <input type="date" value={move.date} onChange={(e) => e.target.value && setMove({ ...move, date: e.target.value })} className="tnum h-10 rounded-xl border border-line bg-surface px-3" />
                  <span className="ml-2 text-xs text-fg-muted">{move.date === todayISO() ? 'today' : formatDate(move.date)}</span>
                </label>
              </>
            )}
          </div>
        )}
        {move && move.target !== 'Parked' && !move.forward && (
          <div className="space-y-2">
            <p className="text-sm text-fg-muted">Moving backwards clears these milestones (you can undo):</p>
            <ul className="space-y-1">
              {move.steps.map((k) => (
                <li key={k} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-sm">
                  <span>{MILESTONE_LABELS[k]}</span>
                  <span className="tnum text-fg-muted">{move.task.m[k]?.date ? formatDate(move.task.m[k]!.date) : move.task.m[k]?.tag}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function ParkedDrop() {
  const { setNodeRef, isOver } = useDroppable({ id: 'Parked' });
  return <div ref={setNodeRef} className={cn('mt-2 h-24 rounded-xl border-2 border-dashed border-transparent', isOver && 'border-brand-400')} aria-hidden />;
}
