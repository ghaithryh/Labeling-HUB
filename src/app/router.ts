// Tiny hash router: every view has its own URL (#board, #tasks/task-<appId>, #task-<appId>) so the
// browser Back button works and a task link can be bookmarked or pasted into Teams.
import { useSyncExternalStore } from 'react';

export type View =
  | 'my-day'
  | 'tasks'
  | 'board'
  | 'calendar'
  | 'team'
  | 'dashboard'
  | 'stats'
  | 'data'
  | 'settings'
  | 'report'
  | 'more';

export const VIEWS: View[] = ['my-day', 'tasks', 'board', 'calendar', 'team', 'dashboard', 'stats', 'data', 'settings', 'report', 'more'];

export interface Route {
  view: View;
  taskId?: string;
  query: URLSearchParams;
}

function parse(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [path, qs = ''] = h.split('?');
  const query = new URLSearchParams(qs);
  const parts = path.split('/').filter(Boolean);
  let view: View | undefined;
  let taskId: string | undefined;
  for (const p of parts) {
    if (p.startsWith('task-')) taskId = decodeURIComponent(p.slice(5));
    else if ((VIEWS as string[]).includes(p)) view = p as View;
  }
  return { view: view ?? (taskId ? 'tasks' : (undefined as unknown as View)), taskId, query };
}

export function buildHash(view: View, taskId?: string, query?: Record<string, string> | URLSearchParams): string {
  const qs = query ? new URLSearchParams(query as Record<string, string>).toString() : '';
  return `#${view}${taskId ? `/task-${encodeURIComponent(taskId)}` : ''}${qs ? `?${qs}` : ''}`;
}

let cached: { hash: string; route: Route } | null = null;
function snapshot(): Route {
  const hash = window.location.hash;
  if (!cached || cached.hash !== hash) cached = { hash, route: parse(hash) };
  return cached.route;
}
function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function navigate(view: View, opts: { taskId?: string; query?: Record<string, string>; replace?: boolean } = {}) {
  const hash = buildHash(view, opts.taskId, opts.query);
  if (opts.replace) window.history.replaceState(null, '', hash);
  else window.location.hash = hash;
  if (opts.replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function currentRoute(): Route {
  return snapshot();
}

export function openTask(appId: string, opts: { replace?: boolean } = {}) {
  const r = snapshot();
  navigate(r.view ?? 'tasks', { taskId: appId, query: Object.fromEntries(r.query), replace: opts.replace });
}

export function closeTask() {
  const r = snapshot();
  if (!r.taskId) return;
  navigate(r.view ?? 'tasks', { query: Object.fromEntries(r.query) });
}

export function taskLink(appId: string): string {
  const base = window.location.href.split('#')[0];
  return `${base}#task-${encodeURIComponent(appId)}`;
}
