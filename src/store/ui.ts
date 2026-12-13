// Transient UI state (not persisted): open dialogs, palette, tour, selection.
import { create } from 'zustand';
import type { Task } from '@/domain/types';

export interface SheetChoice {
  fileName: string;
  sheetNames: string[];
  resolve: (name: string | null) => void;
}

interface UIState {
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  tourOpen: boolean;
  newTaskOpen: boolean;
  newTaskPreset?: Partial<Task>;
  reassignFor?: string[];
  sheetChoice?: SheetChoice;
  busy?: string;
  filtersOpen: boolean;
  /** ids of the list currently on screen, for Previous / Next on the product page */
  navList: string[];
  set: (p: Partial<Omit<UIState, 'set'>>) => void;
}

export const useUI = create<UIState>((set) => ({
  paletteOpen: false,
  shortcutsOpen: false,
  tourOpen: false,
  newTaskOpen: false,
  filtersOpen: false,
  navList: [],
  set: (p) => set(p),
}));
