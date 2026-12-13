import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/store';
import { useUI } from '@/store/ui';
import { useBreakpoint } from '@/lib/useMedia';
import { openTask } from '@/app/router';
import { Button, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/overlays';
import { Avatar } from '@/components/Avatar';
import { toast } from '@/components/ui/toast';
import { MEMBERS, MONTH_NAMES, RA_DIVISIONS, STATUSES, type Member, type RADivision, type Status, type Task } from '@/domain/types';
import { KNOWN_COUNTRIES } from '@/data/import/aliases';
import type { FieldChange } from '@/domain/changes';
import { splitCountries } from '@/data/import/clean';

interface Form {
  productName: string;
  countries: string;
  submissionType: string;
  raDivision: string;
  raPerson: string;
  assignee: string;
  month: string;
  priority: string;
  requestDate: string;
  deadline: string;
  actualDate: string;
  status: string;
  braille: string;
  qrCode: string;
  notes: string;
}

const EMPTY: Form = { productName: '', countries: '', submissionType: '', raDivision: '', raPerson: '', assignee: '', month: '', priority: '', requestDate: '', deadline: '', actualDate: '', status: 'Not-Started', braille: '', qrCode: '', notes: '' };

function fromTask(t: Task): Form {
  return {
    productName: t.productName,
    countries: t.countries.join(', '),
    submissionType: t.submissionType,
    raDivision: t.raDivision ?? '',
    raPerson: t.raPerson ?? '',
    assignee: t.assignee ?? '',
    month: t.month ? String(t.month) : '',
    priority: t.priority ?? '',
    requestDate: t.requestDate ?? '',
    deadline: t.deadline ?? '',
    actualDate: t.actualDate ?? '',
    status: t.status,
    braille: t.braille ?? '',
    qrCode: t.qrCode ?? '',
    notes: t.notes ?? '',
  };
}

function toPartial(f: Form): Partial<Task> {
  const u = (s: string) => (s.trim() ? s.trim() : undefined);
  return {
    productName: f.productName.trim(),
    countries: splitCountries(f.countries),
    submissionType: f.submissionType.trim(),
    raDivision: u(f.raDivision) as RADivision | undefined,
    raPerson: u(f.raPerson),
    assignee: u(f.assignee) as Member | undefined,
    month: f.month ? Number(f.month) : undefined,
    priority: u(f.priority),
    requestDate: u(f.requestDate),
    deadline: u(f.deadline),
    actualDate: u(f.actualDate),
    status: f.status as Status,
    braille: u(f.braille) as Task['braille'],
    qrCode: u(f.qrCode) as Task['qrCode'],
    notes: u(f.notes),
  };
}

export function NewTaskDialog() {
  const open = useUI((s) => s.newTaskOpen);
  const preset = useUI((s) => s.newTaskPreset);
  const set = useUI((s) => s.set);
  const tasks = useApp((s) => s.tasks);
  const bp = useBreakpoint();
  const editing = preset?.appId ? tasks[preset.appId] : undefined;
  const [f, setF] = useState<Form>(EMPTY);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setF(editing ? fromTask(editing) : { ...EMPTY, requestDate: '' });
      setTouched(false);
    }
  }, [open, editing]);

  const suggestions = useMemo(() => {
    const all = Object.values(tasks);
    return {
      types: [...new Set(all.map((t) => t.submissionType).filter(Boolean))].sort(),
      ra: [...new Set(all.map((t) => t.raPerson).filter(Boolean) as string[])].sort(),
      products: [...new Set(all.map((t) => t.productName))].sort(),
    };
  }, [tasks]);

  const errors: Partial<Record<keyof Form, string>> = {};
  if (!f.productName.trim()) errors.productName = 'Product name is required';
  if (!splitCountries(f.countries).length) errors.countries = 'At least one country';
  if (!f.submissionType.trim()) errors.submissionType = 'Type of submission is required';
  if (!f.assignee) errors.assignee = 'Assign a labeling person';
  if (!f.deadline) errors.deadline = 'A deadline lets the app track overdue work';
  if (f.requestDate && f.deadline && f.deadline < f.requestDate) errors.deadline = 'Deadline is before the request date';
  const valid = Object.keys(errors).length === 0;

  const submit = () => {
    setTouched(true);
    if (!valid) return;
    const partial = toPartial(f);
    if (editing) {
      const changes: FieldChange[] = Object.entries(partial).map(([field, value]) => ({ field, value }));
      const r = useApp.getState().updateTask(editing.appId, changes, { label: 'Details edited' });
      if (r.ok) toast.saved(r.changed ? `Updated ${r.changed} field${r.changed === 1 ? '' : 's'}` : 'No changes');
      else return toast.error(r.reason);
    } else {
      const r = useApp.getState().createTask(partial as Partial<Task> & { productName: string });
      if (!r.ok) return toast.error(r.reason);
      toast.saved(`Task created for ${partial.assignee}`);
      if (r.appId) openTask(r.appId);
    }
    set({ newTaskOpen: false });
  };

  const field = (k: keyof Form, label: string, el: React.ReactNode, span2 = false) => (
    <div className={span2 ? 'sm:col-span-2' : ''}>
      <Label htmlFor={`nt-${k}`}>{label}</Label>
      {el}
      {touched && errors[k] && <p className="mt-1 text-xs font-medium text-danger">{errors[k]}</p>}
    </div>
  );
  const bind = (k: keyof Form) => ({ id: `nt-${k}`, value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => set({ newTaskOpen: o })}
      title={editing ? 'Edit task details' : 'New task'}
      description={editing ? editing.productName : 'Create and assign a labeling task'}
      side={bp === 'phone' ? 'full' : bp === 'tablet' ? 'bottom' : 'center'}
      className="sm:max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={() => set({ newTaskOpen: false })}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit}>
            {editing ? 'Save changes' : 'Create task'}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-3 pt-1 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {field('productName', 'Product name *', <Input {...bind('productName')} list="nt-products" autoFocus placeholder="e.g. Zentrovax 20 mg Tablets" />, true)}
        <datalist id="nt-products">{suggestions.products.slice(0, 300).map((p) => <option key={p} value={p} />)}</datalist>
        {field('countries', 'Countries * (comma-separated)', <Input {...bind('countries')} list="nt-countries" placeholder="Jordan, Iraq" />)}
        <datalist id="nt-countries">{KNOWN_COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
        {field('submissionType', 'Type of submission *', <Input {...bind('submissionType')} list="nt-types" placeholder="Artwork update" />)}
        <datalist id="nt-types">{suggestions.types.map((p) => <option key={p} value={p} />)}</datalist>
        {field(
          'assignee',
          'Labeling person *',
          <div className="flex gap-1.5">
            {MEMBERS.map((m) => (
              <button key={m} type="button" onClick={() => setF({ ...f, assignee: m })} aria-pressed={f.assignee === m} title={m} className={`grid h-11 flex-1 place-items-center rounded-xl border ${f.assignee === m ? 'border-brand-500 bg-brand-500/10' : 'border-line'}`}>
                <Avatar name={m} size="sm" />
              </button>
            ))}
          </div>,
        )}
        {field('raDivision', 'RA division', <Select {...bind('raDivision')}><option value="">—</option>{RA_DIVISIONS.map((d) => <option key={d}>{d}</option>)}</Select>)}
        {field('raPerson', 'RA person', <Input {...bind('raPerson')} list="nt-ra" />)}
        <datalist id="nt-ra">{suggestions.ra.map((p) => <option key={p} value={p} />)}</datalist>
        {field('month', 'Month', <Select {...bind('month')}><option value="">—</option>{MONTH_NAMES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</Select>)}
        {field('priority', 'Priority', <Select {...bind('priority')}><option value="">—</option>{['1', 'A', 'B', 'C'].map((p) => <option key={p}>{p}</option>)}</Select>)}
        {field('requestDate', 'Request date', <Input type="date" {...bind('requestDate')} />)}
        {field('deadline', 'Deadline *', <Input type="date" {...bind('deadline')} />)}
        {field('actualDate', 'Actual (target) date', <Input type="date" {...bind('actualDate')} />)}
        {field('status', 'Status', <Select {...bind('status')}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>)}
        {field('braille', 'Braille', <Select {...bind('braille')}><option value="">—</option><option>Yes</option><option>No</option><option>NA</option></Select>)}
        {field('qrCode', 'QR code', <Select {...bind('qrCode')}><option value="">—</option><option>Yes</option><option>No</option><option>NA</option></Select>)}
        {field('notes', 'Notes', <Textarea {...bind('notes')} rows={2} />, true)}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}

export function ReassignDialog() {
  const ids = useUI((s) => s.reassignFor);
  const set = useUI((s) => s.set);
  const tasks = useApp((s) => s.tasks);
  const first = ids?.[0] ? tasks[ids[0]] : undefined;
  const assign = (m: Member) => {
    if (!ids) return;
    const r = useApp.getState().updateMany(ids, [{ field: 'assignee', value: m }], `Reassigned to ${m}`);
    if (r.ok) toast.saved(`Reassigned to ${m}`);
    else toast.error(r.reason);
    set({ reassignFor: undefined });
  };
  return (
    <Sheet open={!!ids} onOpenChange={(o) => !o && set({ reassignFor: undefined })} title="Reassign" description={ids && ids.length > 1 ? `${ids.length} tasks` : first?.productName}>
      <div className="grid gap-2 pt-1">
        {MEMBERS.map((m) => (
          <button key={m} onClick={() => assign(m)} className={`tap flex h-12 items-center gap-3 rounded-xl border px-3 text-left text-sm font-medium hover:bg-surface-2 ${first?.assignee === m ? 'border-brand-400' : 'border-line'}`}>
            <Avatar name={m} size="sm" /> {m} {first?.assignee === m && <span className="ml-auto text-xs text-fg-muted">current</span>}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
