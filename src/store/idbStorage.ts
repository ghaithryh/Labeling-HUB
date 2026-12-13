// IndexedDB-backed storage for zustand's persist middleware. Data stays in this browser only.
import { del, get, set, createStore, type UseStore } from 'idb-keyval';
import type { StateStorage } from 'zustand/middleware';

let store: UseStore | undefined;
function db(): UseStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined;
  store ??= createStore('labeling-hub', 'state');
  return store;
}

const memory = new Map<string, string>();

export const idbStorage: StateStorage = {
  getItem: async (name) => {
    const s = db();
    if (!s) return memory.get(name) ?? null;
    try {
      return (await get<string>(name, s)) ?? null;
    } catch {
      return memory.get(name) ?? null;
    }
  },
  setItem: async (name, value) => {
    const s = db();
    memory.set(name, value);
    if (!s) return;
    try {
      await set(name, value, s);
    } catch {
      /* private mode / quota — keep in memory */
    }
  },
  removeItem: async (name) => {
    memory.delete(name);
    const s = db();
    if (s) await del(name, s).catch(() => undefined);
  },
};

export async function storageEstimate(): Promise<{ usage?: number; quota?: number }> {
  try {
    if (navigator.storage?.estimate) return await navigator.storage.estimate();
  } catch {
    /* ignore */
  }
  return {};
}
