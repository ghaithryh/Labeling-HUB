import { useEffect, useMemo, useState } from 'react';
import { Columns3, Download, Filter, Rows3, Rows4, Search, SlidersHorizontal, UserRoundPen, X, ClipboardCopy, Layers } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp, usePrefs } from '@/store';
import { useDerivedMap, useTaskList } from '@/store/derived';
import { useUI } from '@/store/ui';
import { useBreakpoint } from '@/lib/useMedia';
import { navigate, openTask, closeTask, useRoute } from '@/app/router';
import { canEditTask, isSupervisor } from '@/domain/permissions';
import { MEMBERS, MONTH_NAMES, STATUSES, type Task } from '@/domain/types';
import { STAGE_LABEL } from '@/domain/stage';
import { Avatar } from '@/components/Avatar';
import { Button, EmptyState, Segmented } from '@/components/ui/primitives';
import { DropdownCheckItem, DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger, Popover, PopoverContent, PopoverTrigger, Sheet, Tooltip } from '@/components/ui/overlays';
import { toast } from '@/components/ui/toast';
import { copyText } from '@/lib/share';
import { ProductPage } from '../product/ProductPage';
import { taskSummary } from '../product/taskActions';
import { exportPlan } from '../data/actions';
import { ALL_COLUMNS, type ColumnId } from '@/store/prefs';
import type { GroupBy, ListPrefs, SavedView } from '@/store/types';
import { COLUMN_DEFS, TaskTable, type TableGroup } from './TaskTable';
import { TaskCard } from './TaskCard';
import { FilterPanel } from './FilterPanel';
import { applyFilters, countActiveFilters, SAVED_VIEWS, scopeTasks, sortTasks } from './filtering';

const GROUP_LABELS: Record<GroupBy, string> = {
  none: 'No grouping',
  assignee: 'Labeling person',
  month: 'Month',
  country: 'Country',
  division: 'RA division',
  stage: 'Stage',
};

function buildGroups(tasks: Task[], groupBy: GroupBy, stageOf: (t: Task) => string): TableGroup[] {
  if (groupBy === 'none') return [{ key: '_all', label: 'All', tasks }];
  const map = new Map<string, Task[]>();
  const keyOf = (t: Task): string[] => {
    switch (groupBy) {
      case 'assignee':
        return [t.assignee ?? 'Unassigned'];
      case 'month':
        return [t.month ? String(t.month).padStart(2, '0') : '99'];
      case 'country':
        return t.countries.length ? t.countries : ['—'];
      case 'division':
        return [t.raDivision ?? '—'];
      case 'stage':
        return [stageOf(t)];
    }
  };
  for (const t of tasks) for (const k of keyOf(t)) map.set(k, [...(map.get(k) ?? []), t]);
  const keys = [...map.keys()].sort((a, b) => {
    if (groupBy === 'assignee') return MEMBERS.indexOf(a as never) - MEMBERS.indexOf(b as never);
    return a.localeCompare(b);
  });
  return keys.map((k) => ({
    key: k,
    tasks: map.get(k)!,
    label:
      groupBy === 'assignee' ? (
        <span className="flex items-center gap-2">
          <Avatar name={k === 'Unassigned' ? undefined : k} size="xs" /> {k}
        </span>
      ) : groupBy === 'month' ? (
        k === '99' ? 'No month' : MONTH_NAMES[Number(k) - 1]
      ) : groupBy === 'stage' ? (
        STAGE_LABEL[k as keyof typeof STAGE_LABEL] ?? k
      ) : (
        k
      ),
  }));
}

export function TasksView({ mode }: { mode: 'mine' | 'team' }) {
  const user = useApp((s) => s.user)!;
  const presentation = useApp((s) => s.presentation);
  const setPrefsStore = useApp((s) => s.setPrefs);
  const prefs = usePrefs();
  const list: ListPrefs = mode === 'team' ? prefs.team : prefs.tasks;
  const setList = (fn: (l: ListPrefs) => ListPrefs) => setPrefsStore(user, (p) => (mode === 'team' ? { ...p, team: fn(p.team) } : { ...p, tasks: fn(p.tasks) }));
  const all = useTaskList();
  const { map, today } = useDerivedMap();
  const route = useRoute();
  const bp = useBreakpoint();
  const sup = isSupervisor(user) && !presentation;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastSel, setLastSel] = useState<string | null>(null);
  const filtersOpen = useUI((s) => s.filtersOpen);
  const setUI = useUI((s) => s.set);
  const teamWide = mode === 'team' || isSupervisor(user);

  // Shortcuts from KPI cards: #tasks?view=overdue or ?flag=waiting
  useEffect(() => {
    const v = route.query.get('view') as SavedView | null;
    const flag = route.query.get('flag');
    const assignee = route.query.get('assignee');
    if (!v && !flag && !assignee) return;
    setList((l) => ({
      ...l,
      view: v ?? (flag ? 'active' : l.view),
      filters: { ...l.filters, flags: flag ? [flag] : [], assignee: assignee ? [assignee] : l.filters.assignee },
    }));
    navigate(route.view, { taskId: route.taskId, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.query]);

  const scoped = useMemo(() => scopeTasks(all, user, mode), [all, user, mode]);
  const filtered = useMemo(() => applyFilters(scoped, map, list.filters, list.view, today), [scoped, map, list.filters, list.view, today]);
  const sorted = useMemo(() => sortTasks(filtered, map, list.sort.key, list.sort.dir), [filtered, map, list.sort]);
  const groups = useMemo(() => buildGroups(sorted, list.groupBy, (t) => map.get(t.appId)!.stage), [sorted, list.groupBy, map]);
  const flatIds = useMemo(() => groups.flatMap((g) => g.tasks.map((t) => t.appId)), [groups]);

  useEffect(() => {
    setUI({ navList: flatIds });
  }, [flatIds, setUI]);

  const viewCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const v of SAVED_VIEWS) c[v.id] = applyFilters(scoped, map, { ...list.filters, search: '' }, v.id, today).length;
    return c;
  }, [scoped, map, list.filters, today]);

  const onSelect = (ids: string[], on: boolean, range?: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (range && lastSel) {
        const a = flatIds.indexOf(lastSel);
        const b = flatIds.indexOf(ids[0]);
        const [s, e] = a < b ? [a, b] : [b, a];
        flatIds.slice(s, e + 1).forEach((id) => next.add(id));
      } else ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
    if (ids.length === 1) setLastSel(ids[0]);
  };

  const nFilters = countActiveFilters(list.filters);
  const isDesktop = bp === 'desktop';
  const activeId = route.taskId;
  const bulk = (changes: { field: string; value: unknown }[], label: string) => {
    const r = useApp.getState().updateMany([...selected], changes, label);
    if (r.ok) toast.saved(`${label} · ${r.changed} task${r.changed === 1 ? '' : 's'}`);
    else toast.error(r.reason);
  };

  const filterPanel = <FilterPanel tasks={scoped} filters={list.filters} onChange={(f) => setList((l) => ({ ...l, filters: f }))} showAssignee={teamWide} />;

  const empty = (
    <EmptyState
      icon={<Search className="h-5 w-5" />}
      title={list.view === 'overdue' && !list.filters.search && !nFilters ? `No overdue tasks — nice work, ${user.split(' ')[0]}` : 'No tasks match'}
      body={nFilters || list.filters.search ? 'Try clearing a filter or the search.' : list.view === 'overdue' ? 'Everything is on track.' : 'Nothing in this view yet.'}
      action={
        nFilters || list.filters.search ? (
          <Button size="sm" onClick={() => setList((l) => ({ ...l, filters: { ...l.filters, search: '', status: [], stage: [], country: [], type: [], month: [], division: [], raPerson: [], assignee: [], flags: [] } }))}>
            Clear filters
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Toolbar */}
        <div className="shrink-0 space-y-2.5 border-b border-line bg-surface px-3 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <div className="relative min-w-[9rem] flex-1 lg:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
              <input
                value={list.filters.search}
                onChange={(e) => setList((l) => ({ ...l, filters: { ...l.filters, search: e.target.value } }))}
                placeholder="Search product, country, RA person…"
                aria-label="Search tasks"
                className="h-10 w-full rounded-xl border border-line bg-surface-2 pl-9 pr-9 text-sm focus:border-brand-500 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                data-search-input
              />
              {list.filters.search && (
                <button className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-fg-subtle hover:bg-surface-3" aria-label="Clear search" onClick={() => setList((l) => ({ ...l, filters: { ...l.filters, search: '' } }))}>
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {isDesktop ? (
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant={nFilters ? 'soft' : 'outline'} size="md">
                    <Filter className="h-4 w-4" /> Filters {nFilters > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[11px] text-white">{nFilters}</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="max-h-[70vh] w-[420px] overflow-y-auto scrollbar-thin" align="start">
                  {filterPanel}
                </PopoverContent>
              </Popover>
            ) : (
              <Button variant={nFilters ? 'soft' : 'outline'} size="icon" className="relative h-10 w-11" aria-label="Filters" onClick={() => setUI({ filtersOpen: true })}>
                <SlidersHorizontal className="h-4 w-4" />
                {nFilters > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">{nFilters}</span>}
              </Button>
            )}
            {isDesktop && (
              <>
                {mode === 'team' && (
                  <DropdownMenu>
                    <DropdownTrigger asChild>
                      <Button variant="outline">
                        <Layers className="h-4 w-4" /> {list.groupBy === 'none' ? 'Group' : GROUP_LABELS[list.groupBy]}
                      </Button>
                    </DropdownTrigger>
                    <DropdownContent align="start">
                      <DropdownLabel>Group by</DropdownLabel>
                      {(Object.keys(GROUP_LABELS) as GroupBy[]).map((g) => (
                        <DropdownCheckItem key={g} checked={list.groupBy === g} onCheckedChange={() => setList((l) => ({ ...l, groupBy: g }))}>
                          {GROUP_LABELS[g]}
                        </DropdownCheckItem>
                      ))}
                    </DropdownContent>
                  </DropdownMenu>
                )}
                <div className="flex-1" />
                <DropdownMenu>
                  <DropdownTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Choose columns">
                      <Columns3 className="h-4 w-4" />
                    </Button>
                  </DropdownTrigger>
                  <DropdownContent>
                    <DropdownLabel>Columns</DropdownLabel>
                    {ALL_COLUMNS.map((c) => (
                      <DropdownCheckItem
                        key={c}
                        checked={list.columns.includes(c)}
                        disabled={c === 'product'}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(on) =>
                          setList((l) => ({ ...l, columns: on ? ALL_COLUMNS.filter((x) => l.columns.includes(x) || x === c) : l.columns.filter((x) => x !== c) }))
                        }
                      >
                        {COLUMN_DEFS[c].label}
                      </DropdownCheckItem>
                    ))}
                    <DropdownSeparator />
                    <DropdownItem onSelect={() => setList((l) => ({ ...l, widths: {} }))}>Reset column widths</DropdownItem>
                  </DropdownContent>
                </DropdownMenu>
                <Tooltip content={list.density === 'compact' ? 'Comfortable rows' : 'Compact rows'}>
                  <Button variant="ghost" size="icon" aria-label="Toggle row density" onClick={() => setList((l) => ({ ...l, density: l.density === 'compact' ? 'comfortable' : 'compact' }))}>
                    {list.density === 'compact' ? <Rows3 className="h-4 w-4" /> : <Rows4 className="h-4 w-4" />}
                  </Button>
                </Tooltip>
                <Tooltip content="Export this view to Excel">
                  <Button variant="ghost" size="icon" aria-label="Export this view" onClick={() => exportPlan(sorted, mode === 'team' ? 'labeling-team-view' : `labeling-${user.split(' ')[0].toLowerCase()}-view`)}>
                    <Download className="h-4 w-4" />
                  </Button>
                </Tooltip>
              </>
            )}
          </div>
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 scrollbar-none sm:mx-0 sm:px-0" role="tablist" aria-label="Saved views">
            {SAVED_VIEWS.map((v) => (
              <button
                key={v.id}
                role="tab"
                aria-selected={list.view === v.id}
                onClick={() => setList((l) => ({ ...l, view: v.id }))}
                className={cn(
                  'tap flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors sm:h-8',
                  list.view === v.id ? 'border-ink-800 bg-ink-800 text-white dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300' : 'border-line bg-surface text-fg-muted hover:text-fg',
                )}
              >
                {v.label}
                <span className={cn('tnum rounded-full px-1.5 text-[11px]', list.view === v.id ? 'bg-white/15' : 'bg-surface-2', v.id === 'overdue' && viewCounts[v.id] > 0 && list.view !== v.id && 'bg-danger-bg text-danger-fg')}>
                  {viewCounts[v.id]}
                </span>
              </button>
            ))}
            {!isDesktop && mode === 'team' && (
              <Segmented
                size="sm"
                className="ml-1 shrink-0"
                value={list.groupBy === 'none' ? 'none' : 'assignee'}
                onChange={(g) => setList((l) => ({ ...l, groupBy: g as GroupBy }))}
                options={[
                  { value: 'assignee', label: 'By person' },
                  { value: 'none', label: 'Flat' },
                ]}
              />
            )}
          </div>
        </div>

        {/* Bulk actions */}
        {selected.size > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-brand-500/[0.06] px-3 py-2 sm:px-5" role="toolbar" aria-label="Bulk actions">
            <span className="text-sm font-semibold">{selected.size} selected</span>
            {sup ? (
              <>
                <DropdownMenu>
                  <DropdownTrigger asChild>
                    <Button size="sm" variant="outline">
                      <UserRoundPen className="h-4 w-4" /> Assign
                    </Button>
                  </DropdownTrigger>
                  <DropdownContent align="start">
                    {MEMBERS.map((m) => (
                      <DropdownItem key={m} onSelect={() => bulk([{ field: 'assignee', value: m }], `Assigned to ${m}`)}>
                        <Avatar name={m} size="xs" /> {m}
                      </DropdownItem>
                    ))}
                  </DropdownContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownTrigger asChild>
                    <Button size="sm" variant="outline">
                      Month
                    </Button>
                  </DropdownTrigger>
                  <DropdownContent align="start" className="max-h-80 overflow-y-auto">
                    {MONTH_NAMES.map((name, i) => (
                      <DropdownItem key={name} onSelect={() => bulk([{ field: 'month', value: i + 1 }], `Month → ${name}`)}>
                        {name}
                      </DropdownItem>
                    ))}
                  </DropdownContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownTrigger asChild>
                    <Button size="sm" variant="outline">
                      Status
                    </Button>
                  </DropdownTrigger>
                  <DropdownContent align="start">
                    {STATUSES.map((s) => (
                      <DropdownItem key={s} onSelect={() => bulk([{ field: 'status', value: s }], `Status → ${s}`)}>
                        {s}
                      </DropdownItem>
                    ))}
                  </DropdownContent>
                </DropdownMenu>
              </>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const txt = [...selected].map((id) => useApp.getState().tasks[id]).filter(Boolean).map(taskSummary).join('\n\n');
                await copyText(txt);
                toast.success(`Copied ${selected.size} summaries`);
              }}
            >
              <ClipboardCopy className="h-4 w-4" /> Copy summaries
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        )}

        {/* Content */}
        <div className="min-h-0 flex-1">
          {flatIds.length === 0 ? (
            empty
          ) : isDesktop ? (
            <TaskTable
              groups={groups}
              derived={map}
              columns={list.columns as ColumnId[]}
              widths={list.widths}
              onWidth={(id, w) => setList((l) => ({ ...l, widths: { ...l.widths, [id]: Math.round(w) } }))}
              sort={list.sort}
              onSort={(key) => setList((l) => ({ ...l, sort: { key, dir: l.sort.key === key && l.sort.dir === 'asc' ? 'desc' : 'asc' } }))}
              density={list.density}
              selected={selected}
              onSelect={onSelect}
              activeId={activeId}
              onOpen={(id) => openTask(id, { replace: !!activeId })}
              selectable
            />
          ) : (
            <div className="h-full overflow-y-auto px-3 py-3 sm:px-5">
              {groups.map((g) => (
                <section key={g.key} className="mb-4">
                  {(groups.length > 1 || g.key !== '_all') && (
                    <h3 className="sticky top-0 z-[1] mb-2 flex items-center gap-2 bg-bg/95 py-1.5 text-xs font-semibold uppercase tracking-wide text-fg-muted backdrop-blur">
                      {g.label} <span className="tnum rounded-full bg-surface-2 px-1.5">{g.tasks.length}</span>
                    </h3>
                  )}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {g.tasks.map((t) => (
                      <TaskCard key={t.appId} task={t} d={map.get(t.appId)!} editable={canEditTask(user, t) && !presentation} showAssignee={teamWide} onOpen={() => openTask(t.appId)} active={t.appId === activeId} />
                    ))}
                  </div>
                </section>
              ))}
              <p className="py-4 text-center text-xs text-fg-subtle">
                {flatIds.length} task{flatIds.length === 1 ? '' : 's'}
              </p>
            </div>
          )}
        </div>
        {isDesktop && flatIds.length > 0 && (
          <div className="tnum flex h-8 shrink-0 items-center gap-3 border-t border-line bg-surface px-5 text-xs text-fg-muted">
            <span>
              {flatIds.length} of {scoped.length} tasks
            </span>
            <span>·</span>
            <span>{sorted.reduce((s, t) => s + map.get(t.appId)!.deliverables, 0)} deliverables</span>
            <span className={cn("ml-auto hidden truncate", activeId ? "2xl:inline" : "xl:inline")}>↑↓ move · Enter open · Esc close · Space select · right-click for actions</span>
          </div>
        )}
      </div>

      {/* Master–detail panel (laptop/desktop) */}
      {isDesktop && activeId && (
        <aside className="w-[min(44vw,620px)] min-w-[420px] shrink-0 border-l border-line shadow-[-8px_0_24px_-12px_rgb(var(--shadow-color)/0.12)]" aria-label="Product page">
          <ProductPage appId={activeId} onClose={closeTask} variant="docked" />
        </aside>
      )}

      {/* Phone/tablet filters bottom sheet */}
      <Sheet open={filtersOpen && !isDesktop} onOpenChange={(o) => setUI({ filtersOpen: o })} title="Filters" description="Your filters are personal — nobody else's view changes." side="bottom" footer={<Button variant="primary" onClick={() => setUI({ filtersOpen: false })}>Show {flatIds.length} tasks</Button>}>
        {filterPanel}
      </Sheet>
    </div>
  );
}
