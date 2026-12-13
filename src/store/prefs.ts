import { EMPTY_FILTERS, type ListPrefs, type UserPrefs } from './types';

export const ALL_COLUMNS = [
  'product',
  'countries',
  'type',
  'stage',
  'status',
  'assignee',
  'deadline',
  'next',
  'docs',
  'month',
  'division',
  'raPerson',
  'request',
  'waiting',
  'priority',
] as const;
export type ColumnId = (typeof ALL_COLUMNS)[number];

export const DEFAULT_TASK_COLUMNS: ColumnId[] = ['product', 'countries', 'type', 'stage', 'status', 'deadline', 'next', 'docs', 'raPerson'];
export const DEFAULT_TEAM_COLUMNS: ColumnId[] = ['product', 'countries', 'type', 'assignee', 'stage', 'status', 'deadline', 'docs', 'month'];

export function defaultList(team = false): ListPrefs {
  return {
    view: team ? 'all' : 'active',
    filters: { ...EMPTY_FILTERS },
    sort: { key: 'deadline', dir: 'asc' },
    columns: [...(team ? DEFAULT_TEAM_COLUMNS : DEFAULT_TASK_COLUMNS)],
    widths: {},
    density: 'comfortable',
    groupBy: team ? 'assignee' : 'none',
  };
}

export function defaultPrefs(): UserPrefs {
  return {
    tasks: defaultList(false),
    team: defaultList(true),
    boardScope: 'mine',
    calendarLayers: { milestones: false, completion: false },
    calendarMode: 'month',
    tourDone: false,
    sidebarCollapsed: false,
  };
}
