// Current stage / pending-with derivation. Pure functions, never stored.
import type { MilestoneKey, Milestones, PendingWith, Stage, Step, Task } from './types';

export function stepDone(s?: Step): boolean {
  return !!(s && (s.date || s.tag));
}

export function pvNotRequired(m: Milestones): boolean {
  return m.pvSent?.tag === 'NA' || m.pvReceived?.tag === 'NA';
}

export interface StageInfo {
  stage: Stage;
  pendingWith: PendingWith | null;
}

/** Stage derived from status (override) and milestones (a tag counts as done/skipped). */
export function deriveStage(task: Pick<Task, 'status' | 'm'>): StageInfo {
  const { status, m } = task;
  if (status === 'Dropped' || status === 'Completed - Dropped') return { stage: 'Dropped', pendingWith: null };
  if (status === 'On-hold' || status === 'Completed - On hold') return { stage: 'On hold', pendingWith: null };
  if (status === 'Already Fulfilled') return { stage: 'Already fulfilled', pendingWith: null };
  if (status === 'Completed' || stepDone(m.uploaded)) return { stage: 'Completed', pendingWith: null };

  // Evaluate from the furthest step backwards so a missing early date doesn't hide progress.
  if (stepDone(m.uploadRequested)) return { stage: 'Awaiting upload', pendingWith: 'Design' };

  const pvNA = pvNotRequired(m);
  const srSent = stepDone(m.srSent) || stepDone(m.srReceived);
  const srBack = stepDone(m.srReceived);
  const pvSentReal = !pvNA && (stepDone(m.pvSent) || stepDone(m.pvReceived));
  const pvSent = pvNA || pvSentReal;
  const pvBack = pvNA || stepDone(m.pvReceived);

  if (srBack && pvBack) return { stage: 'Review done', pendingWith: 'Labeling' };

  if (srSent || pvSentReal) {
    const waitSR = srSent && !srBack;
    const waitPV = pvSentReal && !pvBack;
    if (waitSR && waitPV) return { stage: 'Awaiting SR & PV', pendingWith: 'SR & PV' };
    if (waitSR) return { stage: 'Awaiting SR', pendingWith: 'SR' };
    if (waitPV) return { stage: 'Awaiting PV', pendingWith: 'PV' };
    // One review is back and the other hasn't been sent yet.
    if (!srSent || !pvSent) return { stage: 'Ready for review', pendingWith: 'Labeling' };
  }

  if (stepDone(m.mockupReceived)) return { stage: 'Ready for review', pendingWith: 'Labeling' };
  if (stepDone(m.designRequested)) return { stage: 'Awaiting design', pendingWith: 'Design' };
  if (stepDone(m.cmcReceived)) return { stage: 'Ready to prepare', pendingWith: 'Labeling' };
  return { stage: 'Awaiting CMC', pendingWith: 'RA' };
}

export const FINISHED_STAGES: Stage[] = ['Completed', 'Dropped', 'On hold', 'Already fulfilled'];
export function isFinished(stage: Stage): boolean {
  return FINISHED_STAGES.includes(stage);
}

/** Visual tone per stage — reuses the team's Excel colour code. */
export type Tone = 'green' | 'pink' | 'orange' | 'blue' | 'yellow' | 'violet' | 'slate' | 'coral';
export const STAGE_TONE: Record<Stage, Tone> = {
  'Awaiting CMC': 'slate',
  'Ready to prepare': 'coral',
  'Awaiting design': 'violet',
  'Ready for review': 'coral',
  'Awaiting SR': 'pink',
  'Awaiting PV': 'pink',
  'Awaiting SR & PV': 'pink',
  'Review done': 'coral',
  'Awaiting upload': 'yellow',
  Completed: 'green',
  'On hold': 'orange',
  Dropped: 'orange',
  'Already fulfilled': 'blue',
};

export const STAGE_LABEL: Record<Stage, string> = {
  'Awaiting CMC': 'Awaiting CMC',
  'Ready to prepare': 'Ready to prepare',
  'Awaiting design': 'Awaiting design',
  'Ready for review': 'Ready for review',
  'Awaiting SR': 'Awaiting SR',
  'Awaiting PV': 'Awaiting PV',
  'Awaiting SR & PV': 'Awaiting SR & PV',
  'Review done': 'Review done, send for upload',
  'Awaiting upload': 'Awaiting upload',
  Completed: 'Completed',
  'On hold': 'On hold',
  Dropped: 'Dropped',
  'Already fulfilled': 'Already fulfilled',
};

/** Board columns (the three "awaiting review" stages share one column). */
export type BoardColumn =
  | 'Awaiting CMC'
  | 'Ready to prepare'
  | 'Awaiting design'
  | 'Ready for review'
  | 'In review'
  | 'Review done'
  | 'Awaiting upload'
  | 'Completed'
  | 'Parked';

export const BOARD_COLUMNS: BoardColumn[] = [
  'Awaiting CMC',
  'Ready to prepare',
  'Awaiting design',
  'Ready for review',
  'In review',
  'Review done',
  'Awaiting upload',
  'Completed',
];

export function boardColumnOf(stage: Stage): BoardColumn {
  switch (stage) {
    case 'Awaiting SR':
    case 'Awaiting PV':
    case 'Awaiting SR & PV':
      return 'In review';
    case 'Dropped':
    case 'On hold':
    case 'Already fulfilled':
      return 'Parked';
    default:
      return stage;
  }
}

export const BOARD_COLUMN_INDEX: Record<BoardColumn, number> = {
  'Awaiting CMC': 0,
  'Ready to prepare': 1,
  'Awaiting design': 2,
  'Ready for review': 3,
  'In review': 4,
  'Review done': 5,
  'Awaiting upload': 6,
  Completed: 7,
  Parked: -1,
};

/** Milestones that must be recorded to *enter* each column (cumulative order). */
export const COLUMN_ENTRY_STEPS: Record<Exclude<BoardColumn, 'Parked' | 'Awaiting CMC'>, MilestoneKey[]> = {
  'Ready to prepare': ['cmcReceived'],
  'Awaiting design': ['designRequested'],
  'Ready for review': ['mockupReceived'],
  'In review': ['srSent', 'pvSent'],
  'Review done': ['srReceived', 'pvReceived'],
  'Awaiting upload': ['uploadRequested'],
  Completed: ['uploaded'],
};

/** Milestones missing to move a task forward to `target` (empty if already there or past). */
export function stepsToReach(task: Pick<Task, 'm'>, target: BoardColumn): MilestoneKey[] {
  if (target === 'Parked' || target === 'Awaiting CMC') return [];
  const order: (keyof typeof COLUMN_ENTRY_STEPS)[] = [
    'Ready to prepare',
    'Awaiting design',
    'Ready for review',
    'In review',
    'Review done',
    'Awaiting upload',
    'Completed',
  ];
  const pvNA = pvNotRequired(task.m);
  const out: MilestoneKey[] = [];
  for (const col of order) {
    for (const k of COLUMN_ENTRY_STEPS[col]) {
      if ((k === 'pvSent' || k === 'pvReceived') && pvNA) continue;
      if (k === 'srSent' && stepDone(task.m.srReceived)) continue;
      if (k === 'pvSent' && stepDone(task.m.pvReceived)) continue;
      if (!stepDone(task.m[k])) out.push(k);
    }
    if (col === target) break;
  }
  return out;
}

/** Milestones to clear when moving a task backwards to `target`. */
export function stepsToClear(task: Pick<Task, 'm'>, target: BoardColumn): MilestoneKey[] {
  const idx = BOARD_COLUMN_INDEX[target];
  if (idx < 0) return [];
  const order: (keyof typeof COLUMN_ENTRY_STEPS)[] = [
    'Ready to prepare',
    'Awaiting design',
    'Ready for review',
    'In review',
    'Review done',
    'Awaiting upload',
    'Completed',
  ];
  const out: MilestoneKey[] = [];
  for (const col of order) {
    if (BOARD_COLUMN_INDEX[col] <= idx) continue;
    for (const k of COLUMN_ENTRY_STEPS[col]) if (stepDone(task.m[k])) out.push(k);
  }
  return out;
}

export interface NextAction {
  steps: MilestoneKey[];
  label: string;
}

/** The one-tap next step for a task, if Labeling can act on it. */
export function nextAction(task: Pick<Task, 'm' | 'status'>): NextAction | null {
  const { stage } = deriveStage(task);
  const m = task.m;
  const pvNA = pvNotRequired(m);
  switch (stage) {
    case 'Awaiting CMC':
      return { steps: ['cmcReceived'], label: 'CMC received — today' };
    case 'Ready to prepare':
      return { steps: ['designRequested'], label: 'Mockup request sent — today' };
    case 'Awaiting design':
      return { steps: ['mockupReceived'], label: 'Mockup received — today' };
    case 'Ready for review': {
      const steps: MilestoneKey[] = [];
      if (!stepDone(m.srSent) && !stepDone(m.srReceived)) steps.push('srSent');
      if (!pvNA && !stepDone(m.pvSent) && !stepDone(m.pvReceived)) steps.push('pvSent');
      const label =
        steps.length === 2 ? 'Sent to SR & PV — today' : steps[0] === 'pvSent' ? 'Sent to PV — today' : 'Sent to SR — today';
      return { steps: steps.length ? steps : ['srSent'], label };
    }
    case 'Awaiting SR':
      return { steps: ['srReceived'], label: 'SR response received — today' };
    case 'Awaiting PV':
      return { steps: ['pvReceived'], label: 'PV response received — today' };
    case 'Awaiting SR & PV':
      return { steps: ['srReceived', 'pvReceived'], label: 'SR & PV responses received — today' };
    case 'Review done':
      return { steps: ['uploadRequested'], label: 'Sent for upload — today' };
    case 'Awaiting upload':
      return { steps: ['uploaded'], label: 'Mockup uploaded — today' };
    default:
      return null;
  }
}

/** Recorded milestone count out of the applicable ones (PV steps drop out when NA). */
export function milestoneProgress(m: Milestones): { done: number; total: number } {
  const keys: MilestoneKey[] = [
    'cmcReceived',
    'designRequested',
    'mockupReceived',
    'srSent',
    'srReceived',
    'pvSent',
    'pvReceived',
    'uploadRequested',
    'uploaded',
  ];
  let done = 0;
  for (const k of keys) if (stepDone(m[k])) done++;
  return { done, total: keys.length };
}
