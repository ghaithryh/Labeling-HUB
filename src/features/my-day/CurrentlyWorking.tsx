// "Currently working on": individual deliverables in progress, with mock-up items kept apart.
import { useMemo, useState } from 'react';
import { Images, PenLine, X } from 'lucide-react';
import { openTask } from '@/app/router';
import { flattenDeliverables, type DeliverableRow } from '@/domain/deliverables';
import { formatDate } from '@/domain/dates';
import { DOC_KEYS, DOC_LABELS, MEMBERS, type Task, type User } from '@/domain/types';
import { isSupervisor } from '@/domain/permissions';
import type { Derived } from '@/store/derived';
import { Avatar } from '@/components/Avatar';
import { DeliverableChip, DeliverablePopover } from '@/components/deliverables';
import { Button, Card, CardHeader, Input, Select } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';

const STATUS_OPTIONS = ['In process', 'In review', 'Mock-up cycle'] as const;

function sinceOf(r: DeliverableRow): string | undefined {
  const d = r.d;
  if (d.status === 'Mock-up cycle') return d.mockupAt;
  if (d.status === 'In review') return d.reviewSentAt;
  return d.reviewBackAt ?? d.startedAt;
}

export function CurrentlyWorking({ tasks, user, map }: { tasks: Task[]; user: User; map: Map<string, Derived> }) {
  const sup = isSupervisor(user);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [country, setCountry] = useState('');
  const [person, setPerson] = useState('');
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    const all = flattenDeliverables(tasks).filter((r) => !r.d.implied && (STATUS_OPTIONS as readonly string[]).includes(r.d.status));
    // Members see deliverables assigned to them (directly or through their task); the supervisor sees everyone's.
    return sup ? all : all.filter((r) => r.d.assignee === user);
  }, [tasks, sup, user]);

  const countries = useMemo(() => [...new Set(rows.flatMap((r) => r.task.countries))].sort(), [rows]);
  const filtered = rows.filter(
    (r) =>
      (!type || r.d.key === type) &&
      (!status || r.d.status === status) &&
      (!country || r.task.countries.includes(country)) &&
      (!person || r.d.assignee === person) &&
      (!q || r.task.productName.toLowerCase().includes(q.toLowerCase())),
  );
  const working = filtered.filter((r) => r.d.status !== 'Mock-up cycle');
  const mockup = filtered.filter((r) => r.d.status === 'Mock-up cycle');
  const taskCount = new Set(filtered.map((r) => r.task.appId)).size;
  const anyFilter = type || status || country || person || q;

  return (
    <Card className="mt-4" data-testid="currently-working">
      <CardHeader
        title="Currently working on"
        subtitle={`${filtered.length} deliverable${filtered.length === 1 ? '' : 's'} across ${taskCount} task${taskCount === 1 ? '' : 's'} · counted separately from tasks`}
        icon={<PenLine className="h-4 w-4 text-st-violet" />}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 border-b border-line px-3 pb-3 sm:px-4">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Product…" aria-label="Filter by product" className="h-9 w-40 text-xs" />
        <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by deliverable type" className="h-9 w-auto text-xs">
          <option value="">All types</option>
          {DOC_KEYS.map((k) => (
            <option key={k} value={k}>
              {DOC_LABELS[k]}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by deliverable status" className="h-9 w-auto text-xs">
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Filter by country" className="h-9 w-auto text-xs">
          <option value="">All countries</option>
          {countries.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        {sup && (
          <Select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Filter by employee" className="h-9 w-auto text-xs">
            <option value="">Everyone</option>
            {MEMBERS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        )}
        {anyFilter && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setType('');
              setStatus('');
              setCountry('');
              setPerson('');
              setQ('');
            }}
          >
            <X className="h-3.5 w-3.5" /> Clear
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 p-3 sm:p-4 lg:grid-cols-2">
        <Group title="In process & review" icon={<PenLine className="h-3.5 w-3.5" />} rows={working} map={map} showPerson={sup} empty={rows.length ? 'Nothing matches the filters' : 'No deliverables in process. Use a deliverable chip to start one.'} />
        <Group title="Mock-up cycle" icon={<Images className="h-3.5 w-3.5" />} rows={mockup} map={map} showPerson={sup} empty="No deliverables in a mock-up cycle" />
      </div>
    </Card>
  );
}

function Group({ title, icon, rows, map, showPerson, empty }: { title: string; icon: React.ReactNode; rows: DeliverableRow[]; map: Map<string, Derived>; showPerson: boolean; empty: string }) {
  return (
    <section aria-label={title}>
      <h4 className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-fg-muted">
        <span className="flex items-center gap-1.5">
          {icon} {title}
        </span>
        <span className="tnum rounded-full bg-surface-2 px-1.5">{rows.length}</span>
      </h4>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-fg-subtle">{empty}</p>
      ) : (
        <ul className="space-y-1">
          {rows.slice(0, 20).map((r) => {
            const since = sinceOf(r);
            const planned = map.get(r.task.appId)?.planned;
            return (
              <li key={r.d.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-2/60">
                {showPerson && <Avatar name={r.d.assignee} size="xs" />}
                <button className="min-w-0 flex-1 text-left" onClick={() => openTask(r.task.appId)}>
                  <span className="block truncate text-sm font-medium text-fg">{r.task.productName}</span>
                  <span className="block truncate text-xs text-fg-muted">
                    {r.task.countries.join(', ') || '—'}
                    {since ? ` · since ${formatDate(since, { year: false })}` : ''}
                    {planned ? ' · task awaiting CMC' : ''}
                  </span>
                </button>
                <DeliverablePopover task={r.task} dkey={r.d.key}>
                  <button type="button" aria-label={`${r.d.type} for ${r.task.productName}: ${r.d.status}. Edit`} className={cn('shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500')}>
                    <DeliverableChip d={r.d} />
                  </button>
                </DeliverablePopover>
              </li>
            );
          })}
          {rows.length > 20 && <li className="px-2 text-xs text-fg-subtle">+{rows.length - 20} more</li>}
        </ul>
      )}
    </section>
  );
}
