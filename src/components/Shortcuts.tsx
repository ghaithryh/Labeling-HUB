import { useEffect } from 'react';
import { useApp } from '@/store';
import { useUI } from '@/store/ui';
import { closeTask, currentRoute, navigate, openTask } from '@/app/router';
import { sidebarItems } from '@/app/nav';
import { canManageTasks } from '@/domain/permissions';
import { Sheet } from './ui/overlays';
import { Kbd } from './ui/primitives';
import { performUndo } from './ui/toast';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl';

function typingIn(el: EventTarget | null): boolean {
  const n = el as HTMLElement | null;
  if (!n) return false;
  const tag = n.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable;
}

function anyDialogOpen(): boolean {
  return !!document.querySelector('[role="dialog"][data-state="open"], [role="dialog"][aria-modal="true"]');
}

/** Global keyboard shortcuts (desktop). Single keys are ignored while typing. */
export function useGlobalShortcuts() {
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      const app = useApp.getState();
      if (!app.user) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'k') {
        e.preventDefault();
        ui.set({ paletteOpen: !ui.paletteOpen });
        return;
      }
      if (mod && key === 'z' && !e.shiftKey) {
        if (typingIn(e.target)) return; // let the field undo its own text
        e.preventDefault();
        performUndo();
        return;
      }
      if (mod || e.altKey || typingIn(e.target)) return;

      if (e.key === '?') {
        e.preventDefault();
        ui.set({ shortcutsOpen: true });
        return;
      }
      const route = currentRoute();
      // Product page: ← / → walk the list on screen, Esc closes (when no other dialog is on top).
      if (route.taskId && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !ui.paletteOpen) {
        const list = ui.navList;
        const i = list.indexOf(route.taskId);
        const next = e.key === 'ArrowLeft' ? list[i - 1] : list[i + 1];
        if (i >= 0 && next) {
          e.preventDefault();
          openTask(next, { replace: true });
        }
        return;
      }
      if (route.taskId && e.key === 'Escape' && !anyDialogOpen()) {
        closeTask();
        return;
      }
      if (anyDialogOpen()) return;
      if (key === '/') {
        e.preventDefault();
        ui.set({ paletteOpen: true });
        return;
      }
      if (key === 'n' && canManageTasks(app.user)) {
        e.preventDefault();
        ui.set({ newTaskOpen: true, newTaskPreset: undefined });
        return;
      }
      if (key === 'g') {
        pendingG = Date.now();
        return;
      }
      if (pendingG && Date.now() - pendingG < 1200) {
        pendingG = 0;
        const item = sidebarItems(app.user).find((it) => it.shortcut === `g ${key}`);
        if (item) {
          e.preventDefault();
          navigate(item.view);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

const GROUPS: { title: string; items: [string[], string][] }[] = [
  {
    title: 'Anywhere',
    items: [
      [[MOD, 'K'], 'Search & command palette'],
      [['/'], 'Search'],
      [[MOD, 'Z'], 'Undo last change'],
      [['?'], 'This cheat-sheet'],
      [['N'], 'New task (supervisor)'],
    ],
  },
  {
    title: 'Go to',
    items: [
      [['G', 'D'], 'My Day'],
      [['G', 'T'], 'Tasks'],
      [['G', 'B'], 'Board'],
      [['G', 'C'], 'Calendar'],
      [['G', 'P'], 'Team Plan'],
      [['G', 'H'], 'Dashboard / My Stats'],
      [['G', 'I'], 'Data'],
      [['G', 'S'], 'Settings'],
    ],
  },
  {
    title: 'Task table',
    items: [
      [['↑', '↓'], 'Move between rows'],
      [['Enter'], 'Open product page'],
      [['Space'], 'Select row'],
    ],
  },
  {
    title: 'Product page',
    items: [
      [['←', '→'], 'Previous / next task'],
      [['Esc'], 'Close'],
    ],
  },
];

export function ShortcutsDialog() {
  const open = useUI((s) => s.shortcutsOpen);
  const set = useUI((s) => s.set);
  return (
    <Sheet open={open} onOpenChange={(o) => set({ shortcutsOpen: o })} title="Keyboard shortcuts" className="sm:max-w-2xl">
      <div className="grid gap-x-8 gap-y-5 pt-1 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">{g.title}</h3>
            <ul className="space-y-1.5">
              {g.items.map(([keys, label]) => (
                <li key={label} className="flex items-center justify-between gap-3 text-sm">
                  <span>{label}</span>
                  <span className="flex gap-1">
                    {keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
