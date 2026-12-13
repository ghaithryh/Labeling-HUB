// Core domain types for Labeling Hub. Derived values (stage, overdue…) are computed in
// src/domain/*.ts and are never stored.

export const MEMBERS = ['Majd', 'Eyad', 'Ghaith', 'Joseph', 'Dania'] as const;
export type Member = (typeof MEMBERS)[number];
export const SUPERVISOR = 'Jomana Al Jazara' as const;
export type Supervisor = typeof SUPERVISOR;
export type User = Member | Supervisor;
export const USERS: readonly User[] = [...MEMBERS, SUPERVISOR];

export const STATUSES = [
  'Not-Started',
  'In-Process',
  'Mock-up cycle',
  'On-hold',
  'Completed',
  'Completed - On hold',
  'Completed - Dropped',
  'Dropped',
  'Already Fulfilled',
] as const;
export type Status = (typeof STATUSES)[number];

export const RA_DIVISIONS = [
  'Maintenance-Branded',
  'New Submission-Branded',
  'UL-Branded',
  'UL - Biotech',
  'Maintenance-HSP',
  'New Submission-HSP',
  'UL - HSP',
] as const;
export type RADivision = (typeof RA_DIVISIONS)[number];

export const TAGS = ['NA', 'Unified', 'DL', 'On hold'] as const;
export type Tag = (typeof TAGS)[number];

/** Local calendar date, always "YYYY-MM-DD". */
export type ISODate = string;
/** Full timestamp, `new Date().toISOString()`. */
export type ISOTime = string;

export interface Step {
  date?: ISODate;
  tag?: Tag;
}

export const MILESTONES = [
  'cmcReceived',
  'designRequested',
  'mockupReceived',
  'srSent',
  'srReceived',
  'pvSent',
  'pvReceived',
  'uploadRequested',
  'uploaded',
] as const;
export type MilestoneKey = (typeof MILESTONES)[number];

export const MILESTONE_LABELS: Record<MilestoneKey, string> = {
  cmcReceived: 'CMC received',
  designRequested: 'Mockup request sent to Design',
  mockupReceived: 'Mockup received from Design',
  srSent: 'Sent to SR',
  srReceived: 'SR response received',
  pvSent: 'Sent to PV',
  pvReceived: 'PV response received',
  uploadRequested: 'Sent to Design for upload',
  uploaded: 'Mockup uploaded',
};

export const MILESTONE_SHORT: Record<MilestoneKey, string> = {
  cmcReceived: 'CMC',
  designRequested: 'Design request',
  mockupReceived: 'Mockup',
  srSent: 'SR sent',
  srReceived: 'SR back',
  pvSent: 'PV sent',
  pvReceived: 'PV back',
  uploadRequested: 'Upload request',
  uploaded: 'Uploaded',
};

export const DOC_KEYS = ['spc', 'pil', 'apil', 'designedPil', 'box', 'jl', 'tf'] as const;
export type DocKey = (typeof DOC_KEYS)[number];
export const DOC_LABELS: Record<DocKey, string> = {
  spc: 'SPC',
  pil: 'PIL',
  apil: 'aPIL',
  designedPil: 'Designed PIL',
  box: 'Box/label',
  jl: 'JL',
  tf: 'TF',
};
export type Docs = Record<DocKey, number>;

/** Per-deliverable workflow status. Colours follow the team's workbook (see domain/deliverables.ts). */
export const DELIVERABLE_STATUSES = [
  'Not started',
  'In process',
  'Mock-up cycle',
  'In review',
  'On hold',
  'Dropped',
  'Completed',
  'Already fulfilled',
] as const;
export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number];

export interface Deliverable {
  status: DeliverableStatus;
  /** Defaults to the task's labeling person. */
  assignee?: Member;
  startedAt?: ISODate;
  mockupAt?: ISODate;
  reviewSentAt?: ISODate;
  reviewBackAt?: ISODate;
  completedAt?: ISODate;
  note?: string;
  updatedAt?: ISOTime;
  updatedBy?: User;
  /** Import provenance: workbook cell (e.g. "N12") and its raw fill colour. */
  cell?: string;
  colorRaw?: string;
}

export type YesNo = 'Yes' | 'No';
export type YesNoNA = 'Yes' | 'No' | 'NA';

export type Milestones = Partial<Record<MilestoneKey, Step>>;

export interface Cycle {
  round: number;
  m: Milestones;
  archivedAt: ISODate;
  by: User;
}

export interface ThreadEntry {
  id: string;
  by: User;
  at: ISOTime;
  text: string;
}

export interface HistoryEntry {
  by: User;
  at: ISOTime;
  field: string;
  from: unknown;
  to: unknown;
}

export interface Task {
  appId: string;
  sourceRow?: number;
  productNo?: string;
  productName: string;
  countries: string[];
  submissionType: string;
  raDivision?: RADivision;
  raPerson?: string;
  assignee?: Member;
  month?: number;
  priority?: string;
  requestDate?: ISODate;
  deadline?: ISODate;
  actualDate?: ISODate;
  completionDate?: ISODate;
  docs: Docs;
  status: Status;
  archived?: YesNo;
  braille?: YesNoNA;
  qrCode?: YesNoNA;
  m: Milestones;
  cycles: Cycle[];
  veevaTime?: string;
  cmcMistakes?: string;
  notes?: string;
  comments?: string;
  addsOn?: string;
  thread: ThreadEntry[];
  history: HistoryEntry[];
  /**
   * Individually tracked deliverables (SPC, PIL, Box…), one record per type. Each is edited as a
   * whole at path "dl.<key>", so changing one never touches another. Quantities stay in `docs`.
   */
  dl?: Partial<Record<DocKey, Deliverable>>;
  /** Original cell values the app did not understand, keyed by field. Exported unchanged. */
  raw?: Record<string, unknown>;
  createdAt?: ISOTime;
  updatedAt: ISOTime;
  updatedBy?: User;
}

export type Stage =
  | 'Dropped'
  | 'On hold'
  | 'Already fulfilled'
  | 'Completed'
  | 'Awaiting CMC'
  | 'Ready to prepare'
  | 'Awaiting design'
  | 'Ready for review'
  | 'Awaiting SR'
  | 'Awaiting PV'
  | 'Awaiting SR & PV'
  | 'Review done'
  | 'Awaiting upload';

export const STAGES: Stage[] = [
  'Awaiting CMC',
  'Ready to prepare',
  'Awaiting design',
  'Ready for review',
  'Awaiting SR',
  'Awaiting PV',
  'Awaiting SR & PV',
  'Review done',
  'Awaiting upload',
  'Completed',
  'On hold',
  'Dropped',
  'Already fulfilled',
];

export type PendingWith = 'RA' | 'Labeling' | 'Design' | 'SR' | 'PV' | 'SR & PV';

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function emptyDocs(): Docs {
  return { spc: 0, pil: 0, apil: 0, designedPil: 0, box: 0, jl: 0, tf: 0 };
}

export function isMember(u: unknown): u is Member {
  return typeof u === 'string' && (MEMBERS as readonly string[]).includes(u);
}
export function isUser(u: unknown): u is User {
  return typeof u === 'string' && (USERS as readonly string[]).includes(u);
}
export function isStatus(s: unknown): s is Status {
  return typeof s === 'string' && (STATUSES as readonly string[]).includes(s);
}
export function isTag(s: unknown): s is Tag {
  return typeof s === 'string' && (TAGS as readonly string[]).includes(s);
}
