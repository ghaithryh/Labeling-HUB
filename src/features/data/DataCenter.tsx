import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCheck,
  ChevronDown,
  Download,
  FileJson,
  FileSpreadsheet,
  GitMerge,
  HardDrive,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useApp } from '@/store';
import { useBreakpoint } from '@/lib/useMedia';
import { Button, Card, CardHeader, EmptyState, Input, Pill, Select } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/overlays';
import { toast } from '@/components/ui/toast';
import { openTask } from '@/app/router';
import { isSupervisor } from '@/domain/permissions';
import { DELIVERABLE_STATUSES, MEMBERS, RA_DIVISIONS, STATUSES, type Task } from '@/domain/types';
import { deliverableReportCSV } from '@/data/import/deliverableReport';
import { storageEstimate } from '@/store/idbStorage';
import { pickFiles, saveFile } from '@/lib/share';
import { fmtValue, formatBytes, formatDateTime } from '@/lib/format';
import { fieldLabel } from '@/domain/changes';
import type { ReviewItem } from '@/data/import/types';
import { applyMerge, previewMerge, type MergeItem, type UpdatesFile } from '@/data/merge/updates';
import { downloadBackup, exportMyUpdates, exportPlan, readUpdatesFiles, restoreBackupFile } from './actions';
import { LoadDataActions, PrivacyNote } from '@/features/onboarding/Welcome';
import { cn } from '@/lib/cn';
import { Avatar } from '@/components/Avatar';

export function DataCenter() {
  const user = useApp((s) => s.user)!;
  const tasks = useApp((s) => s.tasks);
  const meta = useApp((s) => s.meta);
  const lastSync = useApp((s) => s.prefs[user]?.lastSyncAt);
  const count = Object.keys(tasks).length;
  const sup = isSupervisor(user);
  const [usage, setUsage] = useState<{ usage?: number; quota?: number }>({});
  const [mergeFiles, setMergeFiles] = useState<UpdatesFile[] | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    storageEstimate().then(setUsage);
  }, [count]);

  const mine = useMemo(() => Object.values(tasks).filter((t) => t.assignee === user), [tasks, user]);
  const pendingChanges = useMemo(
    () => Object.values(tasks).reduce((n, t) => n + t.history.filter((h) => h.by === user && (!lastSync || h.at > lastSync)).length, 0),
    [tasks, user, lastSync],
  );

  const startMerge = async () => {
    const files = await pickFiles('.json,application/json', true);
    if (!files.length) return;
    const { files: parsed, errors } = await readUpdatesFiles(files);
    errors.forEach((e) => toast.error("Couldn't read updates file", { body: e }));
    const allowed = sup ? parsed : parsed.filter((f) => f.user === user);
    if (!sup && allowed.length < parsed.length) toast.error('Only your own updates file can be imported', { body: 'Team files are merged by the supervisor.' });
    if (allowed.length) setMergeFiles(allowed);
  };

  return (
    <div className="mx-auto max-w-[1200px] px-3 pb-10 pt-4 sm:px-6 sm:pt-6">
      <div className="mb-4">
        <h2 className="text-2xl font-semibold tracking-tight">Data</h2>
        <p className="text-sm text-fg-muted">Import, export, share updates and keep a backup. Everything stays on this device.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Plan on this device" icon={<FileSpreadsheet className="h-4 w-4" />} subtitle={count ? `${count} tasks` : 'No plan loaded yet'} />
          <div className="space-y-4 px-4 pb-4 sm:px-5">
            {count > 0 && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                <Meta label="Source">{meta.source === 'sample' ? 'Sample data' : meta.source === 'backup' ? 'Backup' : meta.fileName || '—'}</Meta>
                <Meta label="Sheet">{meta.sheetName || '—'}</Meta>
                <Meta label="Imported">{formatDateTime(meta.importedAt)}</Meta>
                <Meta label="By">{meta.importedBy || '—'}</Meta>
              </dl>
            )}
            <LoadDataActions compact />
            <PrivacyNote />
          </div>
        </Card>
        <Card>
          <CardHeader title="Storage" icon={<HardDrive className="h-4 w-4" />} subtitle="Browser storage (IndexedDB)" />
          <div className="px-4 pb-4 sm:px-5">
            <div className="tnum text-2xl font-semibold">{formatBytes(usage.usage)}</div>
            <div className="text-xs text-fg-muted">used of {formatBytes(usage.quota)} available</div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${usage.usage && usage.quota ? Math.max(1, (usage.usage / usage.quota) * 100) : 0}%` }} />
            </div>
            <p className="mt-3 text-xs text-fg-muted">Clearing browser data removes the plan. Keep a backup or the exported Excel file.</p>
          </div>
        </Card>
      </div>

      {count > 0 && <ImportReportCard />}

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="Export to Excel" icon={<Download className="h-4 w-4" />} subtitle="Same sheet name and headers as the original, real dates, status colours, App ID in column AM" />
          <div className="grid gap-2 px-4 pb-4 sm:px-5">
            <Button variant="primary" disabled={!count} onClick={() => exportPlan(Object.values(tasks), 'labeling-plan')}>
              <FileSpreadsheet className="h-4 w-4" /> Export full plan (.xlsx)
            </Button>
            {!sup && (
              <Button variant="outline" disabled={!mine.length} onClick={() => exportPlan(mine, `my-tasks-${user.toLowerCase()}`)}>
                <Download className="h-4 w-4" /> Export my tasks ({mine.length})
              </Button>
            )}
            <p className="text-xs text-fg-muted">On a phone this opens the share sheet (Teams, Outlook, Files…).</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Share updates" icon={<Share2 className="h-4 w-4" />} subtitle={sup ? 'Merge the files your team sends you' : 'Send your changes to Jomana'} />
          <div className="grid gap-2 px-4 pb-4 sm:px-5">
            <Button variant={sup ? 'outline' : 'primary'} disabled={!count} onClick={() => exportMyUpdates(user)}>
              <FileJson className="h-4 w-4" /> Export my updates {pendingChanges ? `(${pendingChanges} changes)` : ''}
            </Button>
            <Button variant={sup ? 'primary' : 'outline'} disabled={!count} onClick={startMerge}>
              <GitMerge className="h-4 w-4" /> {sup ? 'Merge team updates…' : 'Import my updates file…'}
            </Button>
            <p className="text-xs text-fg-muted">Last export: {lastSync ? formatDateTime(lastSync) : 'never'}. Only changes made since then are included.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Backup" icon={<Archive className="h-4 w-4" />} subtitle="Everything: tasks, notes, history, settings" />
          <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2 sm:px-5">
            <Button variant="outline" disabled={!count} onClick={downloadBackup}>
              <Download className="h-4 w-4" /> Download backup
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                const [f] = await pickFiles('.json,application/json');
                if (f) await restoreBackupFile(f);
              }}
            >
              <Upload className="h-4 w-4" /> Restore backup
            </Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="Reset" icon={<Trash2 className="h-4 w-4" />} subtitle="Remove the plan from this browser" />
          <div className="px-4 pb-4 sm:px-5">
            <Button variant="danger" disabled={!count} onClick={() => setConfirmReset(true)}>
              <Trash2 className="h-4 w-4" /> Reset all data…
            </Button>
          </div>
        </Card>
      </div>

      {mergeFiles && <MergeDialog files={mergeFiles} onClose={() => setMergeFiles(null)} />}
      <Sheet
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset all data?"
        description="Tasks, notes and history are removed from this browser. Settings are kept."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button variant="outline" onClick={downloadBackup}>
              Download backup first
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                useApp.getState().reset();
                setConfirmReset(false);
                toast.info('All data removed from this device');
              }}
            >
              Reset
            </Button>
          </>
        }
      >
        <p className="flex items-start gap-2 text-sm text-fg-muted">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> This cannot be undone. The Excel file you imported is not affected.
        </p>
      </Sheet>
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{label}</dt>
      <dd className="truncate font-medium">{children}</dd>
    </div>
  );
}

// ---------------- Import report ----------------

function ImportReportCard() {
  const report = useApp((s) => s.report);
  const [showFixes, setShowFixes] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  if (!report) return null;
  const open = report.review.filter((r) => !r.resolved);
  const withSuggestion = open.filter((r) => r.suggestion !== undefined);
  const fixTotal = report.autoFixes.reduce((s, f) => s + f.count, 0);
  const byCat = new Map<string, typeof report.autoFixes>();
  for (const f of report.autoFixes) byCat.set(f.category, [...(byCat.get(f.category) ?? []), f]);
  const list = showResolved ? report.review : open;

  return (
    <Card className="mt-4" id="import-report">
      <CardHeader
        title="Import report"
        icon={<Wand2 className="h-4 w-4" />}
        subtitle={`${report.fileName ?? ''} · sheet “${report.sheetName}” · ${formatDateTime(report.importedAt)}`}
      />
      <div className="grid grid-cols-2 gap-2 px-4 sm:grid-cols-4 sm:px-5">
        <Mini label="Rows imported" value={report.rowsImported} />
        <Mini label="Auto-fixes" value={fixTotal} />
        <Mini label="Needs your review" value={open.length} tone={open.length ? 'brand' : undefined} />
        <Mini label="Rows skipped" value={report.skippedRows.length} />
      </div>
      <div className="space-y-3 px-4 pb-4 pt-3 sm:px-5">
        {(report.skippedRows.length > 0 || report.unknownColumns.length > 0 || report.missingColumns.length > 0) && (
          <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-xs text-fg-muted">
            {report.skippedRows.length > 0 && (
              <p>
                <strong className="text-fg">Skipped rows:</strong> {report.skippedRows.map((r) => `row ${r.row} (${r.reason})`).join(', ')}
              </p>
            )}
            {report.unknownColumns.length > 0 && (
              <p>
                <strong className="text-fg">Extra columns kept as-is:</strong> {report.unknownColumns.join(', ')}
              </p>
            )}
            {report.missingColumns.length > 0 && (
              <p>
                <strong className="text-fg">Columns not found:</strong> {report.missingColumns.join(', ')}
              </p>
            )}
          </div>
        )}

        {report.deliverables && <DeliverableColours r={report.deliverables} fileName={report.fileName} />}

        <button onClick={() => setShowFixes(!showFixes)} className="tap flex w-full items-center justify-between rounded-xl border border-line px-3 py-2.5 text-left text-sm font-semibold hover:bg-surface-2" aria-expanded={showFixes}>
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-brand-600" /> Fixed automatically ({fixTotal})
          </span>
          <ChevronDown className={cn('h-4 w-4 transition-transform', showFixes && 'rotate-180')} />
        </button>
        {showFixes && (
          <div className="space-y-3">
            {[...byCat].map(([cat, fixes]) => (
              <div key={cat}>
                <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-subtle">{cat}</h4>
                <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                  {fixes.map((f, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2">
                      <span className="text-xs text-fg-muted">{f.column}</span>
                      <span className="min-w-0 break-words">
                        <span className="text-fg-muted line-through decoration-fg-subtle/60">{f.from || '(blank)'}</span> → <span className="font-medium">{f.to || '(blank)'}</span>
                      </span>
                      <span className="tnum ml-auto text-xs text-fg-muted">×{f.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <h3 className="mr-auto flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="h-4 w-4 text-st-orange-fg" /> Needs your review ({open.length})
          </h3>
          <Button variant="ghost" size="sm" onClick={() => setShowResolved(!showResolved)}>
            {showResolved ? 'Hide resolved' : 'Show resolved'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!withSuggestion.length}
            onClick={() => {
              const n = useApp.getState().acceptAllSuggestions();
              toast.saved(`Accepted ${n} suggestion${n === 1 ? '' : 's'}`);
            }}
          >
            <CheckCheck className="h-4 w-4" /> Accept all suggestions ({withSuggestion.length})
          </Button>
        </div>
        {list.length === 0 ? (
          <EmptyState icon={<CheckCheck className="h-6 w-6" />} title="All clear" body="Nothing left to review." className="py-6" />
        ) : (
          <ul className="space-y-2">
            {list.map((r) => (
              <ReviewRow key={r.id} item={r} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function DeliverableColours({ r, fileName }: { r: NonNullable<import('@/data/import/types').ImportReport['deliverables']>; fileName?: string }) {
  const statuses = Object.entries(r.byStatus);
  const needsLook = r.unknown.length + r.approximate.length + r.statusColumnProblems.length;
  return (
    <div className="rounded-xl border border-line p-3 text-xs text-fg-muted" data-testid="deliverable-colour-report">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="mr-auto text-sm font-semibold text-fg">Deliverable cells</h4>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            await saveFile(new Blob(['\ufeff' + deliverableReportCSV(r, fileName)], { type: 'text/csv' }), 'deliverable-colour-report.csv');
            toast.success('Colour report saved', { body: 'Open it in Excel. It stays on this device.' });
          }}
        >
          <Download className="h-4 w-4" /> Colour report (.csv)
        </Button>
      </div>
      <p className="mt-1">
        {r.cellsRead} cells read · {r.explicit} from the status column ·{' '}
        {statuses.length ? statuses.map(([s, n]) => `${n} ${s}`).join(' · ') : 'no colours recognised'}
      </p>
      <ul className="mt-2 space-y-1">
        <li>
          <strong className="text-fg">{r.unknown.length}</strong> unknown colour{r.unknown.length === 1 ? '' : 's'} (status left empty, colour kept — see the review list)
        </li>
        <li>
          <strong className="text-fg">{r.approximate.length}</strong> close shade{r.approximate.length === 1 ? '' : 's'} mapped by colour family — please confirm
        </li>
        <li>
          <strong className="text-fg">{r.uncoloredCount}</strong> cell{r.uncoloredCount === 1 ? '' : 's'} with a quantity but no colour (status implied from the task)
        </li>
        {r.statusColumnProblems.length > 0 && (
          <li>
            <strong className="text-fg">{r.statusColumnProblems.length}</strong> unreadable part{r.statusColumnProblems.length === 1 ? '' : 's'} in the status column
          </li>
        )}
        {r.conditionalFormatting.length > 0 && (
          <li>
            <strong className="text-fg">Conditional formatting</strong> on {r.conditionalFormatting.join(', ')} — colours produced by rules are not read; use fills or the status column.
          </li>
        )}
      </ul>
      {needsLook > 0 && <p className="mt-2 text-[11px]">Colour legend used: purple = In process, yellow = Mock-up cycle, pink = In review (SR/PV), green = Completed, orange = On hold/Dropped, blue = Already fulfilled.</p>}
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone?: 'brand' }) {
  return (
    <div className={cn('rounded-xl border border-line p-3', tone === 'brand' && 'border-brand-300 bg-brand-500/5')}>
      <div className="tnum text-xl font-semibold">{value}</div>
      <div className="text-[11px] font-medium text-fg-muted">{label}</div>
    </div>
  );
}

const KIND_LABEL: Record<ReviewItem['kind'], string> = {
  swap: 'Day/month swap?',
  'invalid-date': 'Invalid date',
  division: 'RA division',
  assignee: 'Unknown person',
  'missing-deadline': 'Missing deadline',
  unparsed: "Couldn't read",
  status: 'Status',
  cmc: 'CMC · supervisor check',
  deliverable: 'Deliverable cell',
};

function ReviewRow({ item }: { item: ReviewItem }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState('');
  const resolve = (action: 'accept' | 'keep' | 'edit', value?: unknown) => {
    const r = useApp.getState().resolveReview(item.id, action, value);
    if (!r.ok) return toast.error(r.reason);
    toast.saved(action === 'keep' ? 'Kept the original' : 'Fixed');
    setEditing(false);
  };
  const toValue = (): unknown => {
    if (!val) return undefined;
    switch (item.valueKind) {
      case 'step':
        return { date: val };
      case 'month':
      case 'number':
        return Number(val);
      case 'deliverableStatus':
        return { status: val };
      default:
        return val;
    }
  };
  return (
    <li className={cn('rounded-xl border p-3', item.resolved ? 'border-line opacity-60' : 'border-line-strong')}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill tone={item.kind === 'swap' || item.kind === 'invalid-date' || item.kind === 'cmc' ? 'orange' : 'slate'}>{KIND_LABEL[item.kind]}</Pill>
            <button className="truncate text-left text-sm font-semibold hover:underline" onClick={() => openTask(item.appId)}>
              {item.productName}
            </button>
            {item.row && <span className="text-xs text-fg-subtle">row {item.row}</span>}
          </div>
          <p className="mt-1 text-sm">
            <span className="text-fg-muted">{item.column}:</span> <span className="font-mono text-[13px]">{item.original || '(blank)'}</span>
            {item.suggestion !== undefined && (
              <>
                {' '}
                → <span className="font-semibold text-st-green-fg">{item.suggestionLabel ?? fmtValue(item.suggestion)}</span>
              </>
            )}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">{item.message}</p>
        </div>
        {item.resolved ? (
          <Pill tone="green">{item.resolved}</Pill>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {item.suggestion !== undefined && (
              <Button size="sm" variant="primary" onClick={() => resolve('accept')}>
                Accept
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => resolve('keep')}>
              Keep original
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(!editing)}>
              Edit
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            resolve('edit', toValue());
          }}
        >
          <ReviewInput item={item} value={val} onChange={setVal} />
          <Button type="submit" size="sm" variant="primary" disabled={!val}>
            Save
          </Button>
        </form>
      )}
    </li>
  );
}

function ReviewInput({ item, value, onChange }: { item: ReviewItem; value: string; onChange: (v: string) => void }) {
  const cls = 'h-10 max-w-xs flex-1';
  const opts = (xs: readonly string[]) => (
    <Select className={cls} value={value} onChange={(e) => onChange(e.target.value)} aria-label={`New value for ${item.column}`}>
      <option value="">Choose…</option>
      {xs.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </Select>
  );
  switch (item.valueKind) {
    case 'date':
    case 'step':
      return <Input type="date" className={cls} value={value} onChange={(e) => onChange(e.target.value)} aria-label={`New date for ${item.column}`} autoFocus />;
    case 'division':
      return opts(RA_DIVISIONS);
    case 'assignee':
      return opts(MEMBERS);
    case 'status':
      return opts(STATUSES);
    case 'yesNoNA':
      return opts(['Yes', 'No', 'NA']);
    case 'deliverableStatus':
      return opts(DELIVERABLE_STATUSES);
    case 'month':
      return opts(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    case 'number':
      return <Input type="number" min={0} className={cls} value={value} onChange={(e) => onChange(e.target.value)} aria-label={`New value for ${item.column}`} autoFocus />;
    default:
      return <Input className={cls} value={value} onChange={(e) => onChange(e.target.value)} aria-label={`New value for ${item.column}`} autoFocus />;
  }
}

// ---------------- Merge preview ----------------

const STATUS_COPY: Record<MergeItem['status'], { label: string; tone: 'green' | 'orange' | 'slate' | 'pink' }> = {
  apply: { label: 'New', tone: 'green' },
  conflict: { label: 'Conflict', tone: 'orange' },
  same: { label: 'Already there', tone: 'slate' },
  missing: { label: 'Task not in plan', tone: 'pink' },
  'not-permitted': { label: 'Not their task', tone: 'pink' },
};

export function MergeDialog({ files, onClose }: { files: UpdatesFile[]; onClose: () => void }) {
  const tasks = useApp((s) => s.tasks);
  const bp = useBreakpoint();
  const preview = useMemo(() => previewMerge(tasks, files), [tasks, files]);
  const [decisions, setDecisions] = useState<Record<string, boolean>>(() => Object.fromEntries(preview.items.map((i) => [i.key, i.apply])));
  const [filter, setFilter] = useState<'all' | 'apply' | 'conflict' | 'skipped'>('all');
  const actionable = (i: MergeItem) => i.status === 'apply' || i.status === 'conflict';
  const items = preview.items.filter((i) => (filter === 'all' ? true : filter === 'apply' ? i.status === 'apply' : filter === 'conflict' ? i.status === 'conflict' : !actionable(i)));
  const chosen = preview.items.filter((i) => actionable(i) && decisions[i.key]);

  // Group rows by task for a readable diff.
  const groups = new Map<string, MergeItem[]>();
  for (const i of items) groups.set(i.change.appId, [...(groups.get(i.change.appId) ?? []), i]);

  const apply = () => {
    const res = applyMerge(useApp.getState().tasks, chosen);
    useApp.getState().replaceTasks(res.tasks, `Merged ${res.applied} updates`, res.touched);
    toast.saved(`Merged ${res.applied} change${res.applied === 1 ? '' : 's'} into ${res.touched.length} task${res.touched.length === 1 ? '' : 's'}`);
    onClose();
  };

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      side={bp === 'phone' ? 'full' : 'center'}
      className="sm:max-w-3xl"
      title="Merge updates — preview"
      description={`${files.length} file${files.length === 1 ? '' : 's'} · ${preview.totals.apply} new · ${preview.totals.conflicts} conflicts · ${preview.totals.same} already applied · ${preview.totals.skipped} skipped`}
      footer={
        <>
          <span className="mr-auto text-xs text-fg-muted">Newest change wins by default. Untick anything you don't want.</span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!chosen.length} onClick={apply}>
            <GitMerge className="h-4 w-4" /> Apply {chosen.length} change{chosen.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap gap-2">
        {preview.perFile.map((f) => (
          <div key={f.user + f.exportedAt} className="flex items-center gap-2 rounded-xl border border-line px-2.5 py-1.5 text-xs">
            <Avatar name={f.user} size="xs" />
            <span className="font-semibold">{f.user}</span>
            <span className="text-fg-muted">
              {f.changes} changes · {f.tasks} tasks{f.conflicts ? ` · ${f.conflicts} conflicts` : ''} · {formatDateTime(f.exportedAt)}
            </span>
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(
          [
            ['all', `All (${preview.items.length})`],
            ['apply', `New (${preview.totals.apply})`],
            ['conflict', `Conflicts (${preview.totals.conflicts})`],
            ['skipped', `Skipped (${preview.totals.same + preview.totals.skipped})`],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={cn('tap h-9 rounded-full border px-3 text-xs font-semibold', filter === k ? 'border-brand-500 bg-brand-500/10 text-brand-700 dark:text-brand-300' : 'border-line text-fg-muted')}>
            {l}
          </button>
        ))}
      </div>
      {groups.size === 0 ? (
        <EmptyState icon={<RotateCcw className="h-6 w-6" />} title="Nothing here" body="No changes in this group." className="py-6" />
      ) : (
        <div className="space-y-3">
          {[...groups].map(([appId, rows]) => (
            <div key={appId} className="rounded-xl border border-line">
              <div className="border-b border-line bg-surface-2/60 px-3 py-2 text-sm font-semibold">{(tasks[appId] as Task | undefined)?.productName ?? rows[0].change.productName}</div>
              <ul className="divide-y divide-line">
                {rows.map((i) => {
                  const s = STATUS_COPY[i.status];
                  const can = actionable(i);
                  return (
                    <li key={i.key} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1 h-5 w-5 shrink-0 accent-brand-600"
                        checked={can && !!decisions[i.key]}
                        disabled={!can}
                        onChange={(e) => setDecisions({ ...decisions, [i.key]: e.target.checked })}
                        aria-label={`Apply ${fieldLabel(i.change.field)} change`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{fieldLabel(i.change.field)}</span>
                          <Pill tone={s.tone}>{s.label}</Pill>
                          <span className="text-xs text-fg-muted">
                            {i.change.by} · {formatDateTime(i.change.at)}
                          </span>
                        </div>
                        <div className="mt-0.5 grid gap-0.5 text-xs sm:grid-cols-2">
                          <span>
                            <span className="text-fg-subtle">Now: </span>
                            {fmtValue(i.current)}
                          </span>
                          <span>
                            <span className="text-fg-subtle">Incoming: </span>
                            <strong>{fmtValue(i.change.value)}</strong>
                          </span>
                        </div>
                        {i.conflictReason && <p className="mt-0.5 text-xs text-st-orange-fg">{i.conflictReason}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
