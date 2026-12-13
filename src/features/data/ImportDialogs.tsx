import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { useUI } from '@/store/ui';
import { Sheet } from '@/components/ui/overlays';
import { Button } from '@/components/ui/primitives';

/** Asked when the workbook has no "Branded - Plan of 2026-H2"-like sheet. */
export function SheetChooser() {
  const choice = useUI((s) => s.sheetChoice);
  const set = useUI((s) => s.set);
  const done = (name: string | null) => {
    choice?.resolve(name);
    set({ sheetChoice: undefined });
  };
  return (
    <Sheet
      open={!!choice}
      onOpenChange={(o) => !o && done(null)}
      title="Which sheet holds the plan?"
      description={choice ? `“${choice.fileName}” has no sheet named like “Branded - Plan of 2026-H2”.` : undefined}
      footer={
        <Button variant="ghost" onClick={() => done(null)}>
          Cancel
        </Button>
      }
    >
      <div className="grid gap-2 pt-1">
        {choice?.sheetNames.map((n) => (
          <button key={n} onClick={() => done(n)} className="tap flex h-12 items-center gap-3 rounded-xl border border-line px-3 text-left text-sm font-medium hover:border-brand-400 hover:bg-surface-2">
            <FileSpreadsheet className="h-4 w-4 text-fg-muted" /> {n}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function BusyOverlay() {
  const busy = useUI((s) => s.busy);
  if (!busy) return null;
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-ink-900/30 backdrop-blur-[1px]" role="status" aria-live="polite">
      <div className="flex items-center gap-3 rounded-2xl bg-surface px-5 py-4 text-sm font-medium shadow-pop">
        <Loader2 className="h-5 w-5 animate-spin text-brand-600 motion-reduce:animate-none" /> {busy}
      </div>
    </div>
  );
}
