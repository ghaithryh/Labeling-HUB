import { BarChart3, CalendarDays, Database, KanbanSquare, LayoutDashboard, ListChecks, MoreHorizontal, Settings, Sun, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { View } from './router';
import { isSupervisor } from '@/domain/permissions';
import type { User } from '@/domain/types';

export interface NavItem {
  view: View;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
}

export function sidebarItems(user?: User): NavItem[] {
  const sup = isSupervisor(user);
  return [
    { view: 'my-day', label: 'My Day', icon: Sun, shortcut: 'g d' },
    { view: 'tasks', label: sup ? 'All Tasks' : 'My Tasks', icon: ListChecks, shortcut: 'g t' },
    { view: 'board', label: 'Board', icon: KanbanSquare, shortcut: 'g b' },
    { view: 'calendar', label: 'Calendar', icon: CalendarDays, shortcut: 'g c' },
    { view: 'team', label: 'Team Plan', icon: Users, shortcut: 'g p' },
    sup
      ? { view: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, shortcut: 'g h' }
      : { view: 'stats', label: 'My Stats', icon: BarChart3, shortcut: 'g h' },
    { view: 'data', label: 'Data', icon: Database, shortcut: 'g i' },
    { view: 'settings', label: 'Settings', icon: Settings, shortcut: 'g s' },
  ];
}

export function bottomItems(user?: User): NavItem[] {
  const sup = isSupervisor(user);
  // Supervisor: My Day (her review queue) first, then the Dashboard; Board moves to More.
  return sup
    ? [
        { view: 'my-day', label: 'My Day', icon: Sun },
        { view: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { view: 'tasks', label: 'Tasks', icon: ListChecks },
        { view: 'calendar', label: 'Calendar', icon: CalendarDays },
        { view: 'more', label: 'More', icon: MoreHorizontal },
      ]
    : [
        { view: 'my-day', label: 'My Day', icon: Sun },
        { view: 'tasks', label: 'Tasks', icon: ListChecks },
        { view: 'board', label: 'Board', icon: KanbanSquare },
        { view: 'calendar', label: 'Calendar', icon: CalendarDays },
        { view: 'more', label: 'More', icon: MoreHorizontal },
      ];
}

/** Everyone lands on My Day. For the supervisor it opens with her second-review queue. */
export function homeView(_user?: User): View {
  void _user;
  return 'my-day';
}

export const VIEW_TITLES: Record<View, string> = {
  'my-day': 'My Day',
  tasks: 'Tasks',
  board: 'Board',
  calendar: 'Calendar',
  team: 'Team Plan',
  dashboard: 'Dashboard',
  stats: 'My Stats',
  data: 'Data center',
  settings: 'Settings',
  report: 'Weekly report',
  more: 'More',
};
