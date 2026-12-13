import { useEffect } from 'react';
import { ChevronsLeft, ChevronsRight, HelpCircle, Moon, Presentation, Search, Sun, Monitor, Plus, LogOut, Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp, usePrefs, reportOpenCount } from '@/store';
import { useUI } from '@/store/ui';
import { navigate, type View } from './router';
import { MOD } from '@/components/Shortcuts';
import { bottomItems, sidebarItems, VIEW_TITLES } from './nav';
import { Avatar, shortName } from '@/components/Avatar';
import { Wordmark } from '@/components/task-bits';
import { Button, Kbd } from '@/components/ui/primitives';
import { DropdownContent, DropdownItem, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger, Tooltip } from '@/components/ui/overlays';
import { MEMBERS, SUPERVISOR, type User } from '@/domain/types';
import { isSupervisor } from '@/domain/permissions';
import { toast } from '@/components/ui/toast';

export function UserMenu({ compact }: { compact?: boolean }) {
  const user = useApp((s) => s.user);
  const setUser = useApp((s) => s.setUser);
  const theme = useApp((s) => s.settings.theme);
  const setSettings = useApp((s) => s.setSettings);
  const switchTo = (u: User) => {
    setUser(u);
    toast.info(`Switched to ${shortName(u)}`, { body: 'Identity is for convenience, not security.' });
  };
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button
          className="tap flex h-10 items-center gap-2 rounded-full border border-line bg-surface pl-1 pr-1 text-sm font-medium text-fg shadow-soft hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:pr-3"
          aria-label={`Signed in as ${user}. Switch user`}
          data-tour="user-chip"
        >
          <Avatar name={user} size="sm" />
          {!compact && <span className="hidden max-w-[120px] truncate sm:inline">{user && shortName(user)}</span>}
        </button>
      </DropdownTrigger>
      <DropdownContent className="w-64">
        <DropdownLabel>Switch user</DropdownLabel>
        {[...MEMBERS, SUPERVISOR].map((u) => (
          <DropdownItem key={u} onSelect={() => switchTo(u)}>
            <Avatar name={u} size="xs" />
            <span className="flex-1">{u === SUPERVISOR ? 'Jomana Al Jazara (Supervisor)' : u}</span>
            {u === user && <Check className="h-4 w-4 text-brand-600" />}
          </DropdownItem>
        ))}
        <p className="px-2.5 py-1.5 text-[11px] leading-snug text-fg-subtle">Picking a name is for convenience, not security — there's no login in Phase 1.</p>
        <DropdownSeparator />
        <DropdownLabel>Theme</DropdownLabel>
        <div className="flex gap-1 px-1.5 pb-1">
          {(
            [
              ['light', Sun, 'Light'],
              ['dark', Moon, 'Dark'],
              ['system', Monitor, 'System'],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              onClick={() => setSettings({ theme: v })}
              className={cn('flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-medium', theme === v ? 'bg-brand-500/10 text-brand-700 dark:text-brand-300' : 'text-fg-muted hover:bg-surface-2')}
              aria-pressed={theme === v}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
        <DropdownSeparator />
        <DropdownItem onSelect={() => setUser(undefined)}>
          <LogOut className="h-4 w-4" /> Back to “Who are you?”
        </DropdownItem>
      </DropdownContent>
    </DropdownMenu>
  );
}

function Sidebar({ view }: { view: View }) {
  const user = useApp((s) => s.user);
  const prefs = usePrefs();
  const setPrefs = useApp((s) => s.setPrefs);
  const reviewOpen = useApp((s) => reportOpenCount(s.report));
  const collapsed = prefs.sidebarCollapsed;
  const toggle = () => user && setPrefs(user, (p) => ({ ...p, sidebarCollapsed: !p.sidebarCollapsed }));
  const items = sidebarItems(user);
  return (
    <aside
      className={cn(
        'no-print hidden shrink-0 flex-col bg-sidebar text-sidebar-text transition-[width] duration-200 sm:flex',
        collapsed ? 'w-[72px]' : 'w-[72px] lg:w-[244px]',
      )}
      aria-label="Main navigation"
      data-tour="sidebar"
    >
      <div className={cn('flex h-16 items-center px-4', collapsed ? 'justify-center' : 'justify-center lg:justify-start lg:px-5')}>
        <span className={cn(collapsed ? 'block' : 'block lg:hidden')}>
          <Wordmark compact inverted />
        </span>
        <span className={cn(collapsed ? 'hidden' : 'hidden lg:block')}>
          <Wordmark inverted />
          <span className="mt-1 block text-[11px] text-sidebar-text/70">Regulatory Affairs · Labeling</span>
        </span>
      </div>
      <nav className="mt-3 flex flex-1 flex-col gap-1 px-3">
        {items.map((it) => {
          const active = view === it.view || (view === 'report' && it.view === 'dashboard');
          const badge = it.view === 'data' && reviewOpen > 0 ? reviewOpen : null;
          const btn = (
            <button
              key={it.view}
              onClick={() => navigate(it.view)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                active ? 'bg-white/10 text-sidebar-active' : 'text-sidebar-text hover:bg-white/5 hover:text-white',
                collapsed ? 'justify-center' : 'justify-center lg:justify-start',
              )}
            >
              {active && <span className="absolute left-0 top-2 h-7 w-1 rounded-r-full bg-brand-500" aria-hidden />}
              <it.icon className={cn('h-5 w-5 shrink-0', active && 'text-brand-400')} />
              <span className={cn(collapsed ? 'sr-only' : 'sr-only lg:not-sr-only')}>{it.label}</span>
              {badge && (
                <span className={cn('ml-auto rounded-full bg-brand-500 px-1.5 text-[11px] font-semibold text-white', collapsed ? 'absolute right-1 top-1' : 'absolute right-1 top-1 lg:static')}>{badge}</span>
              )}
            </button>
          );
          return collapsed ? (
            <Tooltip key={it.view} content={it.label} side="right">
              {btn}
            </Tooltip>
          ) : (
            <span key={it.view} className="contents">
              {btn}
            </span>
          );
        })}
      </nav>
      <div className="p-3">
        <button
          onClick={toggle}
          className="hidden h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-medium text-sidebar-text hover:bg-white/5 lg:flex"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Collapse</>}
        </button>
      </div>
    </aside>
  );
}

function TopBar({ view }: { view: View }) {
  const user = useApp((s) => s.user);
  const presentation = useApp((s) => s.presentation);
  const setPresentation = useApp((s) => s.setPresentation);
  const ui = useUI();
  const sup = isSupervisor(user);
  return (
    <header className="no-print sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/85 px-3 backdrop-blur-md pt-safe sm:h-16 sm:gap-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2 sm:hidden">
        <Wordmark compact />
      </div>
      <h1 className="hidden min-w-0 truncate text-lg font-semibold text-fg sm:block">{VIEW_TITLES[view]}</h1>
      <div className="flex-1" />
      <button
        onClick={() => ui.set({ paletteOpen: true })}
        className="tap hidden h-10 w-full max-w-[340px] items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg-subtle hover:border-line-strong md:flex"
        data-tour="search"
      >
        <Search className="h-4 w-4" />
        <span className="min-w-0 flex-1 truncate text-left">Search or jump to…</span>
        <Kbd>{MOD}</Kbd>
        <Kbd>K</Kbd>
      </button>
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Search" onClick={() => ui.set({ paletteOpen: true })}>
        <Search className="h-5 w-5" />
      </Button>
      {sup && !presentation && (
        <Button variant="primary" size="sm" className="hidden lg:inline-flex" onClick={() => ui.set({ newTaskOpen: true, newTaskPreset: undefined })}>
          <Plus className="h-4 w-4" /> New task
        </Button>
      )}
      {sup && (
        <Tooltip content={presentation ? 'Exit presentation mode' : 'Presentation mode'}>
          <Button
            variant={presentation ? 'soft' : 'ghost'}
            size="icon"
            className="hidden sm:inline-flex"
            aria-label="Presentation mode"
            aria-pressed={presentation}
            onClick={() => {
              setPresentation(!presentation);
              if (!presentation) navigate('dashboard');
            }}
          >
            <Presentation className="h-5 w-5" />
          </Button>
        </Tooltip>
      )}
      <Tooltip content="Keyboard shortcuts (?)">
        <Button variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label="Keyboard shortcuts" onClick={() => ui.set({ shortcutsOpen: true })}>
          <HelpCircle className="h-5 w-5" />
        </Button>
      </Tooltip>
      <UserMenu />
    </header>
  );
}

function BottomTabs({ view }: { view: View }) {
  const user = useApp((s) => s.user);
  const items = bottomItems(user);
  const moreViews: View[] = ['team', 'dashboard', 'stats', 'data', 'settings', 'more', 'report'];
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-safe backdrop-blur-md sm:hidden" aria-label="Main navigation">
      <div className="grid grid-cols-5">
        {items.map((it) => {
          const active = view === it.view || (it.view === 'more' && moreViews.includes(view) && !items.some((x) => x.view === view));
          return (
            <button
              key={it.view}
              onClick={() => navigate(it.view)}
              aria-current={active ? 'page' : undefined}
              className={cn('tap flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', active ? 'text-brand-600 dark:text-brand-400' : 'text-fg-muted')}
            >
              <span className={cn('grid h-7 w-12 place-items-center rounded-full transition-colors', active && 'bg-brand-500/12')}>
                <it.icon className="h-5 w-5" />
              </span>
              {it.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function Shell({ view, children, wide }: { view: View; children: React.ReactNode; wide?: boolean }) {
  const presentation = useApp((s) => s.presentation);
  useEffect(() => {
    document.title = `${VIEW_TITLES[view]} · Labeling Hub`;
  }, [view]);
  return (
    <div className={cn('flex h-[100dvh] overflow-hidden', presentation && 'presentation')}>
      <Sidebar view={view} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar view={view} />
        <main id="main" className={cn('min-h-0 flex-1', wide ? 'overflow-hidden' : 'overflow-y-auto overflow-x-hidden scrollbar-thin')}>
          {children}
        </main>
        <div className="h-[calc(64px+env(safe-area-inset-bottom))] shrink-0 sm:hidden" aria-hidden />
      </div>
      <BottomTabs view={view} />
    </div>
  );
}
