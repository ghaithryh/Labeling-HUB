import { ChevronRight, Keyboard, Presentation, Search, UserRound } from 'lucide-react';
import { useApp } from '@/store';
import { useUI } from '@/store/ui';
import { sidebarItems, bottomItems } from '@/app/nav';
import { navigate } from '@/app/router';
import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/ui/primitives';
import { Wordmark } from '@/components/task-bits';
import { reportOpenCount } from '@/store';

/** Phone-only hub for everything that doesn't fit in the bottom tabs. */
export function MorePage() {
  const user = useApp((s) => s.user);
  const report = useApp((s) => s.report);
  const set = useUI((s) => s.set);
  const inTabs = new Set(bottomItems(user).map((i) => i.view));
  const items = sidebarItems(user).filter((i) => !inTabs.has(i.view));
  const open = reportOpenCount(report);

  return (
    <div className="mx-auto max-w-[640px] px-3 pb-10 pt-4">
      <div className="mb-4 flex items-center justify-between">
        <Wordmark />
      </div>
      <Card className="mb-3 flex items-center gap-3 p-3">
        <Avatar name={user} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{user}</div>
          <div className="text-xs text-fg-muted">Identity for convenience, not security</div>
        </div>
        <button className="tap h-11 rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-surface-2 dark:text-brand-300" onClick={() => useApp.getState().setUser(undefined)}>
          <UserRound className="mr-1 inline h-4 w-4" /> Switch
        </button>
      </Card>
      <Card className="divide-y divide-line overflow-hidden">
        {items.map((it) => (
          <button key={it.view} onClick={() => navigate(it.view)} className="tap flex h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-medium hover:bg-surface-2">
            <it.icon className="h-5 w-5 text-fg-muted" />
            <span className="flex-1">{it.label}</span>
            {it.view === 'data' && open > 0 && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">{open}</span>}
            <ChevronRight className="h-4 w-4 text-fg-subtle" />
          </button>
        ))}
        <button onClick={() => set({ paletteOpen: true })} className="tap flex h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-medium hover:bg-surface-2">
          <Search className="h-5 w-5 text-fg-muted" />
          <span className="flex-1">Search & commands</span>
          <ChevronRight className="h-4 w-4 text-fg-subtle" />
        </button>
        <button onClick={() => useApp.getState().setPresentation(!useApp.getState().presentation)} className="tap flex h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-medium hover:bg-surface-2">
          <Presentation className="h-5 w-5 text-fg-muted" />
          <span className="flex-1">Presentation mode</span>
          <ChevronRight className="h-4 w-4 text-fg-subtle" />
        </button>
        <button onClick={() => set({ shortcutsOpen: true })} className="tap hidden h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-medium hover:bg-surface-2 sm:flex">
          <Keyboard className="h-5 w-5 text-fg-muted" />
          <span className="flex-1">Keyboard shortcuts</span>
        </button>
      </Card>
    </div>
  );
}
