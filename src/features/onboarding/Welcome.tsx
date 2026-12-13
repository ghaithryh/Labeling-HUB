import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, FileSpreadsheet, Lock, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { Wordmark } from '@/components/task-bits';
import { Card } from '@/components/ui/primitives';
import { MEMBERS, SUPERVISOR, type User } from '@/domain/types';
import { useApp } from '@/store';
import { cn } from '@/lib/cn';
import { pickFiles } from '@/lib/share';
import { importPlanFile, loadSampleData } from '@/features/data/actions';
import { useUI } from '@/store/ui';

export function LoadDataActions({ className, compact }: { className?: string; compact?: boolean }) {
  const busy = useUI((s) => s.busy);
  const [drag, setDrag] = useState(false);
  const onPick = async () => {
    const [file] = await pickFiles('.xlsx,.xlsm,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (file) await importPlanFile(file);
  };
  return (
    <div
      className={cn('grid gap-3 sm:grid-cols-2', className)}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f) await importPlanFile(f);
      }}
    >
      <button
        onClick={onPick}
        disabled={!!busy}
        className={cn(
          'tap group flex items-center gap-4 rounded-2xl border-2 border-dashed p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:p-5',
          drag ? 'border-brand-500 bg-brand-500/5' : 'border-line-strong bg-surface hover:border-brand-400 hover:bg-brand-500/5',
        )}
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-600 text-white shadow-soft">
          <Upload className="h-6 w-6" />
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-fg">Import plan (.xlsx)</span>
          <span className="mt-0.5 block text-xs text-fg-muted">{compact ? 'Pick or drop the workbook' : 'Pick 2026-Labeling_plan.xlsx — or drag it here'}</span>
        </span>
      </button>
      <button
        onClick={() => loadSampleData()}
        disabled={!!busy}
        className="tap group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 text-left shadow-soft transition-colors hover:border-line-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:p-5"
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink-800 text-white dark:bg-surface-3">
          <Sparkles className="h-6 w-6" />
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-fg">Try with sample data</span>
          <span className="mt-0.5 block text-xs text-fg-muted">300 synthetic tasks, made-up products</span>
        </span>
      </button>
    </div>
  );
}

export function PrivacyNote({ className }: { className?: string }) {
  return (
    <p className={cn('flex items-start gap-2 text-xs leading-relaxed text-fg-muted', className)}>
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
      <span>
        Your file is read <strong className="font-semibold text-fg">inside this browser</strong> and stored only on this device. Nothing is uploaded — there is no
        server.
      </span>
    </p>
  );
}

export function Welcome() {
  const lastUser = useApp((s) => s.lastUser);
  const setUser = useApp((s) => s.setUser);
  const hasData = useApp((s) => s.order.length > 0);
  const choose = (u: User) => setUser(u);

  return (
    <div className="min-h-[100dvh] overflow-y-auto bg-bg">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-gradient-to-b from-brand-500/10 via-brand-500/[0.03] to-transparent" aria-hidden />
      <div className="relative mx-auto flex min-h-[100dvh] max-w-4xl flex-col px-5 pb-10 pt-[max(2rem,env(safe-area-inset-top))] sm:px-8 sm:pt-14">
        <header className="flex items-center justify-between">
          <div>
            <Wordmark />
            <p className="mt-1.5 text-xs text-fg-muted">Regulatory Affairs · Labeling</p>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-fg-muted sm:inline-flex">
            <Lock className="h-3.5 w-3.5" /> Works offline · data stays on this device
          </span>
        </header>

        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="mt-10 sm:mt-16">
          <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-[40px]">Who are you?</h1>
          <p className="mt-2 max-w-xl text-[15px] text-fg-muted">
            Pick your name to open your personal workspace. Your filters and views are yours alone — nobody else's screen changes.
          </p>

          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {MEMBERS.map((m, i) => (
              <motion.button
                key={m}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * i, duration: 0.25 }}
                onClick={() => choose(m)}
                className={cn(
                  'tap group relative flex flex-col items-center gap-3 rounded-2xl border bg-surface px-3 py-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  lastUser === m ? 'border-brand-400 ring-1 ring-brand-400/40' : 'border-line',
                )}
              >
                <Avatar name={m} size="xl" />
                <span className="text-[15px] font-semibold text-fg">{m}</span>
                <span className="text-xs text-fg-subtle">Labeling team</span>
                {lastUser === m && <span className="absolute right-2 top-2 rounded-full bg-brand-500/10 px-2 py-0.5 text-[10px] font-semibold text-brand-700 dark:text-brand-300">Last used</span>}
              </motion.button>
            ))}
          </div>

          <div className="my-6 flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-fg-subtle">
            <span className="h-px flex-1 bg-line" /> Supervisor <span className="h-px flex-1 bg-line" />
          </div>

          <motion.button
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.25 }}
            onClick={() => choose(SUPERVISOR)}
            className={cn(
              'tap group flex w-full items-center gap-4 rounded-2xl border bg-gradient-to-r from-ink-800 to-ink-700 p-4 text-left text-white shadow-card transition-all hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:p-5',
              lastUser === SUPERVISOR ? 'border-brand-400' : 'border-transparent',
            )}
          >
            <Avatar name={SUPERVISOR} size="lg" className="bg-white/15 ring-2 ring-white/20" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">Jomana Al Jazara</span>
              <span className="block text-sm text-white/70">Supervisor · sees and edits everything, assigns tasks</span>
            </span>
            <ArrowRight className="h-5 w-5 text-white/70 transition-transform group-hover:translate-x-1" />
          </motion.button>

          <p className="mt-4 flex items-center gap-2 text-xs text-fg-subtle">
            <Lock className="h-3.5 w-3.5" /> Choosing a name is for convenience, not security — there is no login in Phase 1.
          </p>
        </motion.section>

        {!hasData && (
          <section className="mt-10">
            <Card className="p-5 sm:p-6">
              <div className="mb-4 flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-brand-500" />
                <h2 className="text-base font-semibold">No plan loaded on this device yet</h2>
              </div>
              <LoadDataActions />
              <PrivacyNote className="mt-4" />
            </Card>
          </section>
        )}
        <footer className="mt-auto pt-10 text-center text-[11px] text-fg-subtle">Labeling Hub · Phase 1 · runs fully in your browser</footer>
      </div>
    </div>
  );
}
