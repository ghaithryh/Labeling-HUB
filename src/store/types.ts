import type { ImportReport } from '@/data/import/types';
import type { User } from '@/domain/types';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface Settings {
  theme: ThemeMode;
  workingDays: boolean;
  staleDays: number;
  followUpDays: number;
  dueSoonDays: number;
  confetti: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  workingDays: false,
  staleDays: 14,
  followUpDays: 5,
  dueSoonDays: 7,
  confetti: true,
};

export type SavedView = 'open' | 'active' | 'planned' | 'overdue' | 'month' | 'completed' | 'cycle' | 'all';

export interface TaskFilters {
  search: string;
  status: string[];
  stage: string[];
  country: string[];
  type: string[];
  month: number[];
  division: string[];
  raPerson: string[];
  assignee: string[];
  flags: string[];
  /** Deliverable type (DocKey) — task matches if it has that deliverable (and status, if set). */
  dlType?: string[];
  /** Deliverable status — matches when any (selected-type) deliverable has it. */
  dlStatus?: string[];
}

export const EMPTY_FILTERS: TaskFilters = {
  search: '',
  status: [],
  stage: [],
  country: [],
  type: [],
  month: [],
  division: [],
  raPerson: [],
  assignee: [],
  flags: [],
  dlType: [],
  dlStatus: [],
};

export type GroupBy = 'none' | 'assignee' | 'month' | 'country' | 'division' | 'stage';

export interface ListPrefs {
  view: SavedView;
  filters: TaskFilters;
  sort: { key: string; dir: 'asc' | 'desc' };
  columns: string[];
  widths: Record<string, number>;
  density: 'compact' | 'comfortable';
  groupBy: GroupBy;
}

export interface UserPrefs {
  tasks: ListPrefs;
  team: ListPrefs;
  boardScope: 'mine' | 'team';
  calendarLayers: { milestones: boolean; completion: boolean };
  calendarMode: 'month' | 'agenda';
  tourDone: boolean;
  lastSyncAt?: string;
  sidebarCollapsed: boolean;
}

export interface DataMeta {
  source?: 'file' | 'sample' | 'backup';
  fileName?: string;
  sheetName?: string;
  importedAt?: string;
  importedBy?: User;
}

export interface PersistedState {
  user?: User;
  lastUser?: User;
  tasks: Record<string, import('@/domain/types').Task>;
  order: string[];
  meta: DataMeta;
  report?: ImportReport;
  settings: Settings;
  prefs: Partial<Record<User, UserPrefs>>;
}
