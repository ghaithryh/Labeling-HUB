// Application store (zustand), persisted to IndexedDB. Every mutation goes through functions that
// enforce permissions, record history (who/when/field/old/new) and push an undo entry.
import { reviewDoneChanges, reviewItem } from '@/domain/review';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { applyChanges, type FieldChange } from '@/domain/changes';
import { todayISO } from '@/domain/dates';
import { canEditField, canManageTasks, isSupervisor } from '@/domain/permissions';
import { deriveStage, stepDone } from '@/domain/stage';
import { stripEffective } from '@/domain/deliverables';
import {
  emptyDocs,
  isMember,
  DOC_LABELS,
  type Deliverable,
  type DocKey,
  type ISODate,
  type MilestoneKey,
  type Status,
  type Step,
  type Task,
  type User,
  SUPERVISOR,
} from '@/domain/types';
import { makeAppId, randomId } from '@/data/appId';
import type { ImportReport, ImportResult, ReviewItem } from '@/data/import/types';
import { idbStorage } from './idbStorage';
import { defaultPrefs } from './prefs';
import { DEFAULT_SETTINGS, type DataMeta, type PersistedState, type Settings, type UserPrefs } from './types';

export interface UndoEntry {
  label: string;
  before: Record<string, Task | null>;
  order?: string[];
}

export type Result = { ok: true; changed: number } | { ok: false; reason: string };

interface Actions {
  setUser: (u: User | undefined) => void;
  loadImport: (result: ImportResult, meta: DataMeta) => { kept: number };
  updateTask: (appId: string, changes: FieldChange[], opts?: { label?: string; silentUndo?: boolean }) => Result;
  updateMany: (appIds: string[], changes: FieldChange[], label?: string) => Result;
  setSteps: (appId: string, steps: MilestoneKey[], value: Step | undefined, label?: string) => Result;
  setStatus: (appId: string, status: Status) => Result;
  /** Write one deliverable record (dl.<key>); undefined stops tracking it. Never touches other deliverables. */
  setDeliverable: (appId: string, key: DocKey, next: Deliverable | undefined, label?: string) => Result;
  /** Second review done: SR response date + reviewed deliverables back to the team, one undo step. */
  completeReview: (appId: string) => Result;
  addNote: (appId: string, text: string) => Result;
  deleteNote: (appId: string, noteId: string) => Result;
  addReviewRound: (appId: string) => Result;
  createTask: (t: Partial<Task> & Pick<Task, 'productName'>) => Result & { appId?: string };
  deleteTask: (appId: string) => Result;
  resolveReview: (id: string, action: 'accept' | 'keep' | 'edit', value?: unknown) => Result;
  acceptAllSuggestions: () => number;
  replaceTasks: (tasks: Record<string, Task>, label: string, touched: string[]) => void;
  undo: () => string | null;
  markSynced: (user: User, at: string) => void;
  restoreBackup: (s: PersistedState) => void;
  reset: () => void;
  setSettings: (p: Partial<Settings>) => void;
  setPrefs: (user: User, fn: (p: UserPrefs) => UserPrefs) => void;
  setPresentation: (on: boolean) => void;
}

export interface AppState extends PersistedState, Actions {
  hydrated: boolean;
  undoStack: UndoEntry[];
  presentation: boolean;
  /** bumps when something celebratory happens (task completed) */
  celebrate: number;
}

const now = () => new Date().toISOString();

/** Changes implied by recording milestones (auto status, completion date). */
export function stepChanges(task: Task, steps: MilestoneKey[], value: Step | undefined, today: ISODate): FieldChange[] {
  const changes: FieldChange[] = steps.map((k) => ({ field: `m.${k}`, value }));
  const nextM = { ...task.m };
  for (const k of steps) {
    if (value) nextM[k] = value;
    else delete nextM[k];
  }
  if (value && task.status === 'Not-Started') changes.push({ field: 'status', value: 'In-Process' });
  if (value && steps.includes('uploaded') && stepDone(value)) {
    if (task.status !== 'Completed') changes.push({ field: 'status', value: 'Completed' });
    if (!task.completionDate) changes.push({ field: 'completionDate', value: value.date ?? today });
  }
  if (!value && steps.includes('uploaded') && task.status === 'Completed') {
    changes.push({ field: 'status', value: 'In-Process' });
  }
  return changes;
}

const initialPersisted: PersistedState = {
  user: undefined,
  lastUser: undefined,
  tasks: {},
  order: [],
  meta: {},
  report: undefined,
  settings: DEFAULT_SETTINGS,
  prefs: {},
};

export const useApp = create<AppState>()(
  persist(
    (set, get) => {
      const pushUndo = (entry: UndoEntry) => set((s) => ({ undoStack: [...s.undoStack.slice(-49), entry] }));

      const commit = (appId: string, changes: FieldChange[], by: User, label: string, silentUndo = false): Result => {
        const s = get();
        const task = s.tasks[appId];
        if (!task) return { ok: false, reason: 'Task not found' };
        for (const c of changes) {
          const field = c.field.startsWith('thread') ? 'thread' : c.field.split('.')[0] === 'raw' ? 'raw' : c.field;
          if (!canEditField(by, task, field, c.value)) {
            return { ok: false, reason: task.assignee ? `View only — assigned to ${task.assignee}` : 'Only the supervisor can change this' };
          }
        }
        const res = applyChanges(task, changes, by, now());
        if (!res.history.length) return { ok: true, changed: 0 };
        if (!silentUndo) pushUndo({ label, before: { [appId]: task } });
        const becameComplete = deriveStage(task).stage !== 'Completed' && deriveStage(res.task).stage === 'Completed';
        set((st) => ({ tasks: { ...st.tasks, [appId]: res.task }, celebrate: becameComplete ? st.celebrate + 1 : st.celebrate }));
        return { ok: true, changed: res.history.length };
      };

      const requireUser = (): User | null => get().user ?? null;

      return {
        ...initialPersisted,
        hydrated: false,
        undoStack: [],
        presentation: false,
        celebrate: 0,

        setUser: (u) => set({ user: u, lastUser: u ?? get().lastUser }),

        loadImport: (result, meta) => {
          const prev = get().tasks;
          let kept = 0;
          const tasks: Record<string, Task> = {};
          for (const t of result.tasks) {
            const old = prev[t.appId];
            if (old) {
              // Keep local-only data (history, notes thread) when refreshing from a master plan.
              const ids = new Set(t.thread.map((n) => n.id));
              const thread = [...t.thread, ...old.thread.filter((n) => !ids.has(n.id))].sort((a, b) => a.at.localeCompare(b.at));
              tasks[t.appId] = { ...t, history: old.history, thread, createdAt: old.createdAt ?? t.createdAt };
              kept++;
            } else tasks[t.appId] = t;
          }
          set({
            tasks,
            order: result.tasks.map((t) => t.appId),
            report: result.report,
            meta: { ...meta, importedAt: result.report.importedAt, sheetName: result.report.sheetName },
            undoStack: [],
          });
          return { kept };
        },

        updateTask: (appId, changes, opts = {}) => {
          const user = requireUser();
          if (!user) return { ok: false, reason: 'Pick your name first' };
          return commit(appId, changes, user, opts.label ?? 'Edit', opts.silentUndo);
        },

        updateMany: (appIds, changes, label = 'Bulk edit') => {
          const user = requireUser();
          if (!canManageTasks(user)) return { ok: false, reason: 'Only the supervisor can bulk-edit' };
          const s = get();
          const before: Record<string, Task> = {};
          const next = { ...s.tasks };
          const at = now();
          let changed = 0;
          for (const id of appIds) {
            const t = next[id];
            if (!t) continue;
            const res = applyChanges(t, changes, user!, at);
            if (res.history.length) {
              before[id] = t;
              next[id] = res.task;
              changed++;
            }
          }
          if (changed) {
            pushUndo({ label, before });
            set({ tasks: next });
          }
          return { ok: true, changed };
        },

        setSteps: (appId, steps, value, label) => {
          const user = requireUser();
          const task = get().tasks[appId];
          if (!user || !task) return { ok: false, reason: 'Not available' };
          return commit(appId, stepChanges(task, steps, value, todayISO()), user, label ?? 'Milestone');
        },

        completeReview: (appId) => {
          const user = requireUser();
          const task = get().tasks[appId];
          if (!user || !task) return { ok: false, reason: 'Not available' };
          const item = reviewItem(task, todayISO());
          if (!item) return { ok: false, reason: 'Nothing is waiting for review on this task' };
          return commit(appId, reviewDoneChanges(item, todayISO(), user, now()), user, 'Second review done');
        },

        setDeliverable: (appId, key, next, label) => {
          const user = requireUser();
          if (!user) return { ok: false, reason: 'Pick your name first' };
          const value = next ? stripEffective({ ...next, updatedAt: now(), updatedBy: user }) : undefined;
          return commit(appId, [{ field: `dl.${key}`, value }], user, label ?? `${DOC_LABELS[key]} updated`);
        },

        setStatus: (appId, status) => {
          const user = requireUser();
          const task = get().tasks[appId];
          if (!user || !task) return { ok: false, reason: 'Not available' };
          const changes: FieldChange[] = [{ field: 'status', value: status }];
          if ((status === 'Completed' || status === 'Completed - Dropped' || status === 'Completed - On hold') && !task.completionDate)
            changes.push({ field: 'completionDate', value: todayISO() });
          return commit(appId, changes, user, `Status → ${status}`);
        },

        addNote: (appId, text) => {
          const user = requireUser();
          if (!user) return { ok: false, reason: 'Pick your name first' };
          const entry = { id: randomId('n'), by: user, at: now(), text: text.trim() };
          if (!entry.text) return { ok: false, reason: 'Empty note' };
          return commit(appId, [{ field: 'thread', value: entry }], user, 'Note added');
        },

        deleteNote: (appId, noteId) => {
          const user = requireUser();
          if (!user) return { ok: false, reason: 'Pick your name first' };
          return commit(appId, [{ field: 'thread-', value: noteId }], user, 'Note removed');
        },

        addReviewRound: (appId) => {
          const user = requireUser();
          const task = get().tasks[appId];
          if (!user || !task) return { ok: false, reason: 'Not available' };
          const keys: MilestoneKey[] = ['mockupReceived', 'srSent', 'srReceived', 'pvSent', 'pvReceived'];
          const archived = Object.fromEntries(keys.filter((k) => task.m[k]).map((k) => [k, task.m[k]]));
          if (!Object.keys(archived).length) return { ok: false, reason: 'Nothing to archive yet' };
          const round = (task.cycles.at(-1)?.round ?? 0) + 1;
          const pvNA = task.m.pvSent?.tag === 'NA';
          const changes: FieldChange[] = [
            { field: 'cycles', value: [...task.cycles, { round, m: archived, archivedAt: todayISO(), by: user }] },
            ...keys.map((k) => ({ field: `m.${k}`, value: pvNA && (k === 'pvSent' || k === 'pvReceived') ? task.m[k] : undefined })),
          ];
          if (task.status !== 'Mock-up cycle') changes.push({ field: 'status', value: 'Mock-up cycle' });
          return commit(appId, changes, user, `Review round ${round + 1} started`);
        },

        createTask: (partial) => {
          const user = requireUser();
          if (!canManageTasks(user)) return { ok: false, reason: 'Only the supervisor can create tasks' };
          const at = now();
          const countries = partial.countries ?? [];
          const submissionType = partial.submissionType ?? '';
          let appId = makeAppId(undefined, partial.productName, countries, submissionType + at);
          while (get().tasks[appId]) appId += 'x';
          const task: Task = {
            countries,
            submissionType,
            docs: emptyDocs(),
            status: 'Not-Started',
            m: {},
            cycles: [],
            thread: [],
            ...partial,
            appId,
            history: [{ by: user!, at, field: 'created', from: null, to: partial.productName }],
            createdAt: at,
            updatedAt: at,
            updatedBy: user!,
          };
          pushUndo({ label: 'Task created', before: { [appId]: null }, order: get().order });
          set((s) => ({ tasks: { ...s.tasks, [appId]: task }, order: [...s.order, appId] }));
          return { ok: true, changed: 1, appId };
        },

        deleteTask: (appId) => {
          const user = requireUser();
          if (!canManageTasks(user)) return { ok: false, reason: 'Only the supervisor can delete tasks' };
          const s = get();
          const t = s.tasks[appId];
          if (!t) return { ok: false, reason: 'Task not found' };
          pushUndo({ label: `Deleted ${t.productName}`, before: { [appId]: t }, order: s.order });
          const tasks = { ...s.tasks };
          delete tasks[appId];
          set({ tasks, order: s.order.filter((id) => id !== appId) });
          return { ok: true, changed: 1 };
        },

        resolveReview: (id, action, value) => {
          const s = get();
          const user = s.user;
          const report = s.report;
          const item = report?.review.find((r) => r.id === id);
          if (!user || !report || !item) return { ok: false, reason: 'Review item not found' };
          // Ambiguous CMC records are a supervisor decision (no receipt date is ever inferred).
          if (item.kind === 'cmc' && !isSupervisor(user)) return { ok: false, reason: `Only ${SUPERVISOR} can confirm CMC records` };
          const task = s.tasks[item.appId];
          let result: Result = { ok: true, changed: 0 };
          if (task && action !== 'keep') {
            const newValue = action === 'accept' ? item.suggestion : value;
            if (newValue === undefined || newValue === '') return { ok: false, reason: 'No value to apply' };
            const changes: FieldChange[] = [{ field: item.field, value: newValue }];
            if (task.raw && item.field in task.raw) changes.push({ field: `raw.${item.field}`, value: undefined });
            // Review fixes are data clean-up by whoever imported: record history, skip permission checks.
            const res = applyChanges(task, changes, user, now());
            pushUndo({ label: 'Review fix', before: { [task.appId]: task } });
            set((st) => ({ tasks: { ...st.tasks, [task.appId]: res.task } }));
            result = { ok: true, changed: res.history.length };
          }
          const resolved: ReviewItem['resolved'] = action === 'accept' ? 'accepted' : action === 'keep' ? 'kept' : 'edited';
          set((st) => ({
            report: st.report && {
              ...st.report,
              review: st.report.review.map((r) => (r.id === id ? { ...r, resolved } : r)),
            },
          }));
          return result;
        },

        acceptAllSuggestions: () => {
          const s = get();
          const items = s.report?.review.filter((r) => !r.resolved && r.suggestion !== undefined) ?? [];
          let n = 0;
          for (const it of items) if (get().resolveReview(it.id, 'accept').ok) n++;
          return n;
        },

        replaceTasks: (tasks, label, touched) => {
          const s = get();
          const before: Record<string, Task | null> = {};
          for (const id of touched) before[id] = s.tasks[id] ?? null;
          pushUndo({ label, before });
          set({ tasks });
        },

        undo: () => {
          const s = get();
          const entry = s.undoStack.at(-1);
          if (!entry) return null;
          const tasks = { ...s.tasks };
          for (const [id, t] of Object.entries(entry.before)) {
            if (t) tasks[id] = t;
            else delete tasks[id];
          }
          set({ tasks, order: entry.order ?? s.order, undoStack: s.undoStack.slice(0, -1) });
          return entry.label;
        },

        markSynced: (user, at) =>
          set((s) => ({ prefs: { ...s.prefs, [user]: { ...(s.prefs[user] ?? defaultPrefs()), lastSyncAt: at } } })),

        restoreBackup: (data) =>
          set({
            user: data.user ?? get().user,
            lastUser: data.lastUser ?? get().lastUser,
            tasks: data.tasks ?? {},
            order: data.order ?? Object.keys(data.tasks ?? {}),
            meta: { ...(data.meta ?? {}), source: 'backup' },
            report: data.report,
            settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) },
            prefs: data.prefs ?? {},
            undoStack: [],
          }),

        reset: () => set({ ...initialPersisted, settings: get().settings, lastUser: get().lastUser, undoStack: [] }),

        setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),

        setPrefs: (user, fn) => set((s) => ({ prefs: { ...s.prefs, [user]: fn(s.prefs[user] ?? defaultPrefs()) } })),

        setPresentation: (on) => set({ presentation: on }),
      };
    },
    {
      name: 'labeling-hub-v1',
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s): PersistedState => ({
        user: s.user,
        lastUser: s.lastUser,
        tasks: s.tasks,
        order: s.order,
        meta: s.meta,
        report: s.report,
        settings: s.settings,
        prefs: s.prefs,
      }),
      onRehydrateStorage: () => () => {
        useApp.setState({ hydrated: true });
      },
    },
  ),
);

export function usePrefs(): UserPrefs {
  const user = useApp((s) => s.user);
  const p = useApp((s) => (user ? s.prefs[user] : undefined));
  return p ?? DEFAULT_PREFS;
}
const DEFAULT_PREFS = defaultPrefs();

export function persistedSnapshot(): PersistedState {
  const s = useApp.getState();
  return {
    user: s.user,
    lastUser: s.lastUser,
    tasks: s.tasks,
    order: s.order,
    meta: s.meta,
    report: s.report,
    settings: s.settings,
    prefs: s.prefs,
  };
}

export function reportOpenCount(report?: ImportReport): number {
  return report?.review.filter((r) => !r.resolved).length ?? 0;
}

export { isMember };
