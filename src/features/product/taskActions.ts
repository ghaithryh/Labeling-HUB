// Store mutations wrapped with user feedback (toast + Undo).
import { useApp, type Result } from '@/store';
import { toast } from '@/components/ui/toast';
import { todayISO, formatDate, formatDMY } from '@/domain/dates';
import type { FieldChange } from '@/domain/changes';
import { MILESTONE_LABELS, MILESTONES, type MilestoneKey, type Status, type Step, type Task } from '@/domain/types';
import { deriveStage, STAGE_LABEL } from '@/domain/stage';
import { totalDeliverables } from '@/domain/overdue';
import { DOC_KEYS, DOC_LABELS } from '@/domain/types';

function feedback(r: Result, okTitle: string, body?: string): boolean {
  if (!r.ok) {
    toast.error(r.reason);
    return false;
  }
  if (r.changed) toast.saved(okTitle, { body });
  return true;
}

export const actions = {
  steps(task: Task, steps: MilestoneKey[], value: Step | undefined, label?: string) {
    const r = useApp.getState().setSteps(task.appId, steps, value, label);
    const what = steps.map((s) => MILESTONE_LABELS[s]).join(' & ');
    const after = useApp.getState().tasks[task.appId];
    const stage = after ? STAGE_LABEL[deriveStage(after).stage] : '';
    return feedback(r, value ? `${what}: ${value.date ? formatDate(value.date) : value.tag}` : `${what} cleared`, stage ? `Now: ${stage}` : undefined);
  },
  today(task: Task, steps: MilestoneKey[]) {
    return actions.steps(task, steps, { date: todayISO() });
  },
  status(task: Task, status: Status) {
    return feedback(useApp.getState().setStatus(task.appId, status), `Status → ${status}`);
  },
  update(task: Task, changes: FieldChange[], label = 'Saved') {
    return feedback(useApp.getState().updateTask(task.appId, changes, { label }), label);
  },
  note(task: Task, text: string) {
    return feedback(useApp.getState().addNote(task.appId, text), 'Note added');
  },
  reviewDone(task: Task) {
    const r = useApp.getState().completeReview(task.appId);
    const after = useApp.getState().tasks[task.appId];
    const stage = after ? STAGE_LABEL[deriveStage(after).stage] : '';
    return feedback(r, `Second review done: ${task.productName}`, stage ? `Now: ${stage}` : undefined);
  },
  round(task: Task) {
    return feedback(useApp.getState().addReviewRound(task.appId), 'New review round started', 'Previous mockup/SR/PV dates archived');
  },
};

export function taskSummary(t: Task): string {
  const { stage, pendingWith } = deriveStage(t);
  const lines = [
    `${t.productName} — ${t.countries.join(', ') || '—'}`,
    `Type: ${t.submissionType || '—'}${t.raDivision ? ` · ${t.raDivision}` : ''}`,
    `Labeling: ${t.assignee ?? '—'} · RA: ${t.raPerson ?? '—'}`,
    `Status: ${t.status} · Stage: ${STAGE_LABEL[stage]}${pendingWith ? ` (pending with ${pendingWith})` : ''}`,
    `Deadline: ${t.deadline ? formatDMY(t.deadline) : '—'}${t.requestDate ? ` · Requested ${formatDMY(t.requestDate)}` : ''}`,
  ];
  const ms = MILESTONES.filter((k) => t.m[k]).map((k) => `  • ${MILESTONE_LABELS[k]}: ${t.m[k]!.date ? formatDMY(t.m[k]!.date) : t.m[k]!.tag}`);
  if (ms.length) lines.push('Milestones:', ...ms);
  const docs = DOC_KEYS.filter((k) => t.docs[k] > 0).map((k) => `${t.docs[k]} ${DOC_LABELS[k]}`);
  if (docs.length) lines.push(`Deliverables (${totalDeliverables(t)}): ${docs.join(', ')}`);
  return lines.join('\n');
}

export function followUpMessage(t: Task, party: string, since?: string): string {
  const what = party === 'Design' ? 'mockup' : party === 'SR' ? 'second review (SR)' : party === 'PV' ? 'PV review' : 'SR/PV review';
  return `Hi, kindly any update on the ${t.productName} (${t.countries.join(', ') || '—'}) ${what} sent on ${since ? formatDMY(since) : '—'}?`;
}
