import { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { DELIVERABLE_STATUSES, DOC_KEYS, DOC_LABELS, MONTH_NAMES, RA_DIVISIONS, STAGES, STATUSES, MEMBERS, type DocKey, type Task } from '@/domain/types';
import { STAGE_LABEL } from '@/domain/stage';
import { Button } from '@/components/ui/primitives';
import type { TaskFilters } from '@/store/types';
import { EMPTY_FILTERS } from '@/store/types';
import { FLAG_FILTERS, uniqueValues } from './filtering';

type Key = Exclude<keyof TaskFilters, 'search'>;

function Group({ title, values, selected, onToggle, labelOf, searchable }: { title: string; values: (string | number)[]; selected: (string | number)[]; onToggle: (v: string | number) => void; labelOf?: (v: string | number) => string; searchable?: boolean }) {
  const [open, setOpen] = useState(selected.length > 0);
  const [q, setQ] = useState('');
  const shown = q ? values.filter((v) => (labelOf ? labelOf(v) : String(v)).toLowerCase().includes(q.toLowerCase())) : values;
  if (!values.length) return null;
  return (
    <div className="border-b border-line py-2 last:border-0">
      <button className="flex h-10 w-full items-center justify-between text-left text-sm font-medium text-fg" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>
          {title}
          {selected.length > 0 && <span className="ml-2 rounded-full bg-brand-500/10 px-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300">{selected.length}</span>}
        </span>
        <ChevronDown className={cn('h-4 w-4 text-fg-subtle transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="pb-2">
          {searchable && values.length > 8 && (
            <div className="relative mb-2">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-fg-subtle" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find ${title.toLowerCase()}…`} className="h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-2 text-sm focus:border-brand-500 focus:outline-none" />
            </div>
          )}
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto scrollbar-thin">
            {shown.map((v) => {
              const on = selected.includes(v);
              return (
                <button
                  key={String(v)}
                  onClick={() => onToggle(v)}
                  aria-pressed={on}
                  className={cn(
                    'tap min-h-9 rounded-lg border px-2.5 text-xs font-medium transition-colors sm:min-h-8',
                    on ? 'border-brand-500 bg-brand-500/10 text-brand-700 dark:text-brand-300' : 'border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg',
                  )}
                >
                  {labelOf ? labelOf(v) : String(v)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function FilterPanel({ tasks, filters, onChange, showAssignee }: { tasks: Task[]; filters: TaskFilters; onChange: (f: TaskFilters) => void; showAssignee?: boolean }) {
  const vals = useMemo(
    () => ({
      country: uniqueValues(tasks, (t) => t.countries),
      type: uniqueValues(tasks, (t) => t.submissionType),
      month: uniqueValues(tasks, (t) => t.month),
      raPerson: uniqueValues(tasks, (t) => t.raPerson),
      division: RA_DIVISIONS.filter((d) => tasks.some((t) => t.raDivision === d)),
    }),
    [tasks],
  );
  const toggle = (key: Key, v: string | number) => {
    const cur = (filters[key] ?? []) as (string | number)[];
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
    onChange({ ...filters, [key]: next });
  };
  return (
    <div>
      <Group title="Quick flags" values={FLAG_FILTERS.map((f) => f.id)} labelOf={(v) => FLAG_FILTERS.find((f) => f.id === v)!.label} selected={filters.flags} onToggle={(v) => toggle('flags', v)} />
      <Group title="Stage" values={STAGES} labelOf={(v) => STAGE_LABEL[v as keyof typeof STAGE_LABEL]} selected={filters.stage} onToggle={(v) => toggle('stage', v)} />
      <Group title="Status" values={[...STATUSES]} selected={filters.status} onToggle={(v) => toggle('status', v)} />
      <Group title="Deliverable type" values={[...DOC_KEYS]} labelOf={(v) => DOC_LABELS[v as DocKey]} selected={filters.dlType ?? []} onToggle={(v) => toggle('dlType', v)} />
      <Group title="Deliverable status" values={[...DELIVERABLE_STATUSES]} selected={filters.dlStatus ?? []} onToggle={(v) => toggle('dlStatus', v)} />
      {showAssignee && <Group title="Labeling person" values={[...MEMBERS]} selected={filters.assignee} onToggle={(v) => toggle('assignee', v)} />}
      <Group title="Country" values={vals.country} selected={filters.country} onToggle={(v) => toggle('country', v)} searchable />
      <Group title="Type of submission" values={vals.type} selected={filters.type} onToggle={(v) => toggle('type', v)} searchable />
      <Group title="Month" values={vals.month} labelOf={(v) => MONTH_NAMES[(v as number) - 1]} selected={filters.month} onToggle={(v) => toggle('month', v)} />
      <Group title="RA division" values={vals.division} selected={filters.division} onToggle={(v) => toggle('division', v)} />
      <Group title="RA person" values={vals.raPerson} selected={filters.raPerson} onToggle={(v) => toggle('raPerson', v)} searchable />
      <div className="flex justify-between pt-3">
        <Button variant="ghost" size="sm" onClick={() => onChange({ ...EMPTY_FILTERS, search: filters.search })}>
          Clear all
        </Button>
      </div>
    </div>
  );
}
