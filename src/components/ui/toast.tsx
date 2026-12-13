import { create } from 'zustand';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, TriangleAlert, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useApp } from '@/store';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  tone?: 'success' | 'info' | 'error';
  undo?: boolean;
  action?: { label: string; onClick: () => void };
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, 'id'>) => number;
  dismiss: (id: number) => void;
}

let nextId = 1;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = nextId++;
    set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
    window.setTimeout(() => get().dismiss(id), t.tone === 'error' ? 6000 : t.undo ? 6000 : 3500);
    return id;
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
}));

export const toast = {
  success: (title: string, opts: Partial<Toast> = {}) => useToasts.getState().push({ title, tone: 'success', ...opts }),
  info: (title: string, opts: Partial<Toast> = {}) => useToasts.getState().push({ title, tone: 'info', ...opts }),
  error: (title: string, opts: Partial<Toast> = {}) => useToasts.getState().push({ title, tone: 'error', ...opts }),
  /** A change was saved: offer Undo. */
  saved: (title: string, opts: Partial<Toast> = {}) => useToasts.getState().push({ title, tone: 'success', undo: true, ...opts }),
};

export function performUndo() {
  const label = useApp.getState().undo();
  if (label) toast.info(`Undone: ${label}`);
  else toast.info('Nothing to undo');
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[70] flex flex-col items-center gap-2 px-3 sm:bottom-6 sm:items-end sm:px-6"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-pop',
            )}
            role={t.tone === 'error' ? 'alert' : 'status'}
          >
            <span className="mt-0.5">
              {t.tone === 'error' ? (
                <TriangleAlert className="h-5 w-5 text-danger" />
              ) : t.tone === 'success' ? (
                <CheckCircle2 className="h-5 w-5 text-success" />
              ) : (
                <Info className="h-5 w-5 text-brand-500" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-fg">{t.title}</p>
              {t.body && <p className="mt-0.5 text-xs text-fg-muted">{t.body}</p>}
            </div>
            {t.undo && (
              <button
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand-700 hover:bg-brand-500/10 dark:text-brand-300"
                onClick={() => {
                  dismiss(t.id);
                  performUndo();
                }}
              >
                <Undo2 className="h-4 w-4" /> Undo
              </button>
            )}
            {t.action && (
              <button
                className="inline-flex h-8 items-center rounded-lg px-2 text-sm font-semibold text-brand-700 hover:bg-brand-500/10 dark:text-brand-300"
                onClick={() => {
                  dismiss(t.id);
                  t.action!.onClick();
                }}
              >
                {t.action.label}
              </button>
            )}
            <button className="grid h-8 w-8 place-items-center rounded-lg text-fg-subtle hover:bg-surface-2" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
