import { useMemo, useState } from 'react';
import { Command } from 'cmdk';
import * as Dialog from '@radix-ui/react-dialog';
import { AlarmClock, FilePlus2, Keyboard, Moon, Presentation, Search, Sun, Undo2, UserRound, Download, ListChecks } from 'lucide-react';
import { useApp } from '@/store';
import { useUI } from '@/store/ui';
import { useDerivedMap } from '@/store/derived';
import { navigate, openTask } from '@/app/router';
import { sidebarItems } from '@/app/nav';
import { canManageTasks } from '@/domain/permissions';
import { USERS } from '@/domain/types';
import { Avatar } from './Avatar';
import { StagePill } from './task-bits';
import { performUndo } from './ui/toast';
import { exportPlan } from '@/features/data/actions';

const itemCls =
  'flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-xl px-3 py-2 text-sm text-fg aria-selected:bg-brand-500/10 aria-selected:text-fg data-[disabled=true]:opacity-50';
const groupCls = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-fg-subtle';

export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const set = useUI((s) => s.set);
  const user = useApp((s) => s.user);
  const tasks = useApp((s) => s.tasks);
  const theme = useApp((s) => s.settings.theme);
  const { map } = useDerivedMap();
  const [q, setQ] = useState('');

  const close = () => {
    set({ paletteOpen: false });
    setQ('');
  };
  const run = (fn: () => void) => () => {
    close();
    fn();
  };

  // Products: show the best matches only once the user types (fast with ~600 rows).
  const products = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const words = s.split(/\s+/);
    return Object.values(tasks)
      .filter((t) => {
        const hay = `${t.productName} ${t.countries.join(' ')} ${t.submissionType} ${t.assignee ?? ''} ${t.productNo ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 30);
  }, [q, tasks]);

  if (!user) return null;
  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? set({ paletteOpen: true }) : close())}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-ink-900/40 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <Dialog.Content className="fixed inset-x-2 top-2 z-[60] mx-auto max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-pop sm:top-[12vh] data-[state=open]:animate-pop-in">
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          <Dialog.Description className="sr-only">Jump to a product, view or action</Dialog.Description>
          <Command shouldFilter label="Command palette" className="flex max-h-[min(70vh,560px)] flex-col">
            <div className="flex items-center gap-2 border-b border-line px-4">
              <Search className="h-4 w-4 shrink-0 text-fg-muted" />
              <Command.Input value={q} onValueChange={setQ} autoFocus placeholder="Search products, views, actions…" className="h-14 w-full bg-transparent text-[15px] text-fg outline-none placeholder:text-fg-subtle" />
            </div>
            <Command.List className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="px-3 py-8 text-center text-sm text-fg-muted">No matches. Try a product name or a country.</Command.Empty>
              {products.length > 0 && (
                <Command.Group heading="Products" className={groupCls}>
                  {products.map((t) => {
                    const d = map.get(t.appId);
                    return (
                      <Command.Item key={t.appId} value={`product ${t.productName} ${t.countries.join(' ')} ${t.submissionType} ${t.appId}`} onSelect={run(() => openTask(t.appId))} className={itemCls}>
                        <Avatar name={t.assignee} size="xs" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{t.productName}</span>
                          <span className="block truncate text-xs text-fg-muted">
                            {t.countries.join(', ')} · {t.submissionType}
                          </span>
                        </span>
                        {d && <StagePill stage={d.stage} short />}
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              )}
              <Command.Group heading="Actions" className={groupCls}>
                <Command.Item value="overdue tasks late" onSelect={run(() => navigate('tasks', { query: { view: 'overdue' } }))} className={itemCls}>
                  <AlarmClock className="h-4 w-4 text-danger" /> Show overdue tasks
                </Command.Item>
                <Command.Item value="waiting follow up" onSelect={run(() => navigate('tasks', { query: { flag: 'waiting' } }))} className={itemCls}>
                  <ListChecks className="h-4 w-4 text-fg-muted" /> Waiting on others
                </Command.Item>
                {canManageTasks(user) && (
                  <Command.Item value="new task create add" onSelect={run(() => set({ newTaskOpen: true, newTaskPreset: undefined }))} className={itemCls}>
                    <FilePlus2 className="h-4 w-4 text-brand-600" /> New task
                  </Command.Item>
                )}
                <Command.Item value="undo last change" onSelect={run(performUndo)} className={itemCls}>
                  <Undo2 className="h-4 w-4 text-fg-muted" /> Undo last change
                </Command.Item>
                <Command.Item value="export excel xlsx plan" onSelect={run(() => exportPlan(Object.values(useApp.getState().tasks), 'labeling-plan'))} className={itemCls}>
                  <Download className="h-4 w-4 text-fg-muted" /> Export full plan (.xlsx)
                </Command.Item>
                <Command.Item
                  value="theme dark light mode toggle"
                  onSelect={run(() => useApp.getState().setSettings({ theme: document.documentElement.classList.contains('dark') ? 'light' : 'dark' }))}
                  className={itemCls}
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4 text-fg-muted" /> : <Moon className="h-4 w-4 text-fg-muted" />} Toggle dark mode
                </Command.Item>
                <Command.Item value="presentation mode demo" onSelect={run(() => useApp.getState().setPresentation(!useApp.getState().presentation))} className={itemCls}>
                  <Presentation className="h-4 w-4 text-fg-muted" /> Presentation mode
                </Command.Item>
                <Command.Item value="keyboard shortcuts help" onSelect={run(() => set({ shortcutsOpen: true }))} className={itemCls}>
                  <Keyboard className="h-4 w-4 text-fg-muted" /> Keyboard shortcuts
                </Command.Item>
              </Command.Group>
              <Command.Group heading="Go to" className={groupCls}>
                {sidebarItems(user).map((it) => (
                  <Command.Item key={it.view} value={`go ${it.label}`} onSelect={run(() => navigate(it.view))} className={itemCls}>
                    <it.icon className="h-4 w-4 text-fg-muted" /> {it.label}
                    {it.shortcut && <span className="ml-auto hidden text-xs text-fg-subtle sm:inline">{it.shortcut}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Switch user" className={groupCls}>
                {USERS.filter((u) => u !== user).map((u) => (
                  <Command.Item key={u} value={`switch user ${u}`} onSelect={run(() => useApp.getState().setUser(u))} className={itemCls}>
                    <Avatar name={u} size="xs" /> Switch to {u}
                  </Command.Item>
                ))}
                <Command.Item value="switch user sign out pick name" onSelect={run(() => useApp.getState().setUser(undefined))} className={itemCls}>
                  <UserRound className="h-4 w-4 text-fg-muted" /> Pick a different name…
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
