// The SharePoint list schema proposed as the system of record (docs/M365-INTEGRATION.md), and
// the mapping between it and the app's Task. Column internal names are stable ASCII.
import { DOC_KEYS, DOC_LABELS, type Deliverable, type DocKey, type Task } from '@/domain/types';
import { deliverableStatusText } from '@/domain/deliverables';

export interface ListColumn {
  name: string;
  type: 'Text' | 'Note' | 'Number' | 'DateTime' | 'Choice' | 'MultiChoice' | 'Person' | 'Boolean';
  required?: boolean;
  indexed?: boolean;
  unique?: boolean;
  choices?: readonly string[];
  description: string;
}

const TASK_COLUMNS: ListColumn[] = [
  { name: 'AppId', type: 'Text', required: true, indexed: true, unique: true, description: 'Permanent record id (App ID). Never reused.' },
  { name: 'Title', type: 'Text', required: true, description: 'Product name (incl. strength and dosage form).' },
  { name: 'ProductKey', type: 'Text', indexed: true, description: 'Normalised product name for duplicate detection.' },
  { name: 'Countries', type: 'MultiChoice', required: true, description: 'Controlled country list.' },
  { name: 'SubmissionType', type: 'Choice', required: true, description: 'Controlled list of submission types.' },
  { name: 'RADivision', type: 'Choice', description: 'Controlled list.' },
  { name: 'RAPerson', type: 'Person', description: 'Requester (Entra ID user).' },
  { name: 'LabelingPerson', type: 'Person', indexed: true, description: 'Assignee (Entra ID user).' },
  { name: 'LabelingPersonName', type: 'Text', description: 'Assignee team name, maintained by the backend from LabelingPerson (used by authorization).' },
  { name: 'Status', type: 'Choice', required: true, description: 'Workbook status list.' },
  { name: 'RequestDate', type: 'DateTime', description: 'Date only.' },
  { name: 'Deadline', type: 'DateTime', indexed: true, description: 'Submission deadline (date only).' },
  { name: 'CmcReceived', type: 'DateTime', description: 'CMC received date — empty until received. Never inferred.' },
  { name: 'CompletionDate', type: 'DateTime', description: 'Date only.' },
  { name: 'Milestones', type: 'Note', description: 'JSON of workflow steps (design, SR, PV, upload…).' },
  { name: 'DeliverableStatus', type: 'Note', description: 'Machine-readable per-deliverable status text (same as the workbook column).' },
  { name: 'DeliverablesJson', type: 'Note', description: 'Full per-deliverable records (assignee, dates, comment, last modified) as JSON.' },
  { name: 'Archived', type: 'Boolean', description: 'Controlled archive (records are never hard-deleted by sync).' },
  { name: 'SourceRow', type: 'Number', description: 'Original workbook row (provenance only, not an id).' },
  { name: 'Version', type: 'Number', required: true, description: 'Incremented on every write (with the SharePoint eTag for concurrency).' },
  { name: 'ModifiedAtApp', type: 'DateTime', description: 'Server time of the last app write (UTC).' },
  { name: 'ModifiedByOid', type: 'Text', description: 'Entra object id of the last writer (from the validated token).' },
];

const DL_COLUMNS: ListColumn[] = DOC_KEYS.flatMap((k) => [
  { name: `${pascal(k)}Qty`, type: 'Number' as const, description: `${DOC_LABELS[k]} quantity.` },
  { name: `${pascal(k)}Status`, type: 'Choice' as const, description: `${DOC_LABELS[k]} deliverable status.` },
]);

export const LIST_COLUMNS: ListColumn[] = [...TASK_COLUMNS, ...DL_COLUMNS];

/** Separate list for an append-only audit trail (one row per field change). */
export const AUDIT_COLUMNS: ListColumn[] = [
  { name: 'AppId', type: 'Text', required: true, indexed: true, description: 'Record changed.' },
  { name: 'Field', type: 'Text', required: true, description: 'Field path, e.g. status, m.srSent, dl.spc.' },
  { name: 'OldValue', type: 'Note', description: 'JSON.' },
  { name: 'NewValue', type: 'Note', description: 'JSON.' },
  { name: 'ChangedBy', type: 'Person', required: true, description: 'Authenticated Entra ID user (never a name typed in the client).' },
  { name: 'ChangedAt', type: 'DateTime', required: true, description: 'Server time (UTC).' },
  { name: 'Source', type: 'Choice', choices: ['App', 'Excel', 'Forms', 'Import', 'Admin'], description: 'Where the change came from.' },
];

function pascal(k: DocKey): string {
  return k.charAt(0).toUpperCase() + k.slice(1);
}

export function taskToListFields(t: Task, productKey: (n: string) => string): Record<string, unknown> {
  const f: Record<string, unknown> = {
    AppId: t.appId,
    Title: t.productName,
    ProductKey: productKey(t.productName),
    Countries: t.countries,
    SubmissionType: t.submissionType || null,
    RADivision: t.raDivision ?? null,
    Status: t.status,
    RequestDate: t.requestDate ?? null,
    Deadline: t.deadline ?? null,
    CmcReceived: t.m.cmcReceived?.date ?? null,
    CompletionDate: t.completionDate ?? null,
    LabelingPersonName: t.assignee ?? null,
    Milestones: JSON.stringify(t.m),
    DeliverableStatus: deliverableStatusText(t),
    DeliverablesJson: t.dl ? JSON.stringify(t.dl) : null,
    Archived: t.archived === 'Yes',
    SourceRow: t.sourceRow ?? null,
  };
  for (const k of DOC_KEYS) {
    f[`${pascal(k)}Qty`] = t.docs[k] || null;
    f[`${pascal(k)}Status`] = t.dl?.[k]?.status ?? null;
  }
  return f;
}

export function listFieldsToDeliverables(f: Record<string, unknown>): Partial<Record<DocKey, Pick<Deliverable, 'status'>>> {
  const out: Partial<Record<DocKey, Pick<Deliverable, 'status'>>> = {};
  for (const k of DOC_KEYS) {
    const s = f[`${pascal(k)}Status`];
    if (typeof s === 'string' && s) out[k] = { status: s as Deliverable['status'] };
  }
  return out;
}
