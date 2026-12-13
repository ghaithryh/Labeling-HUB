import * as Dialog from '@radix-ui/react-dialog';
import { cn } from '@/lib/cn';
import { useBreakpoint } from '@/lib/useMedia';
import { useApp } from '@/store';
import { closeTask } from '@/app/router';
import { ProductPage } from './ProductPage';

/** Product page as a right drawer (laptop/tablet) or a full-screen page (phone). */
export function ProductOverlay({ appId }: { appId: string }) {
  const bp = useBreakpoint();
  const name = useApp((s) => s.tasks[appId]?.productName ?? 'Task');
  const full = bp === 'phone';
  return (
    <Dialog.Root open onOpenChange={(o) => !o && closeTask()}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn('fixed inset-0 z-50 bg-ink-900/30 data-[state=open]:animate-fade-in', full && 'bg-transparent')} />
        <Dialog.Content
          className={cn(
            'fixed z-50 flex flex-col overflow-hidden bg-surface shadow-pop focus:outline-none',
            full ? 'inset-0 data-[state=open]:animate-[slideInUp_200ms_ease-out]' : 'right-0 top-0 h-[100dvh] w-full max-w-[640px] border-l border-line data-[state=open]:animate-[slideInRight_200ms_ease-out]',
          )}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <Dialog.Title className="sr-only">{name}</Dialog.Title>
          <Dialog.Description className="sr-only">Product page with workflow, documents, notes and activity</Dialog.Description>
          <ProductPage appId={appId} onClose={closeTask} variant={full ? 'full' : 'drawer'} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
