import { useEffect, useSyncExternalStore } from 'react';
import { useApp } from '@/store';
import type { ThemeMode } from '@/store/types';

/**
 * Mirror of the theme choice in localStorage, read by the inline script in index.html before the
 * first paint (IndexedDB is async, so it can't be used there). UI preference only — never data.
 */
export const THEME_STORAGE_KEY = 'labeling-hub-theme';

export function storeThemeHint(theme: ThemeMode) {
  try {
    if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* private mode: the app still applies the theme after load */
  }
}

const mq = () => window.matchMedia('(prefers-color-scheme: dark)');
function subscribeSystem(cb: () => void) {
  const m = mq();
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}
export function useSystemDark(): boolean {
  return useSyncExternalStore(subscribeSystem, () => mq().matches, () => false);
}

export function resolveDark(theme: ThemeMode, systemDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && systemDark);
}

/** Applies light/dark/system theme to <html>; follows the OS until the user picks manually. */
export function useThemeController() {
  const theme = useApp((s) => s.settings.theme);
  const systemDark = useSystemDark();
  useEffect(() => {
    const dark = resolveDark(theme, systemDark);
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0B101C' : '#1F2A44');
    storeThemeHint(theme);
  }, [theme, systemDark]);
}

/** The single theme toggle: flips light ↔ dark from what is showing now and remembers it. */
export function useThemeToggle() {
  const theme = useApp((s) => s.settings.theme);
  const setSettings = useApp((s) => s.setSettings);
  const systemDark = useSystemDark();
  const dark = resolveDark(theme, systemDark);
  return {
    dark,
    following: theme === 'system',
    toggle: () => setSettings({ theme: dark ? 'light' : 'dark' }),
    followSystem: (on: boolean) => setSettings({ theme: on ? 'system' : dark ? 'dark' : 'light' }),
  };
}
