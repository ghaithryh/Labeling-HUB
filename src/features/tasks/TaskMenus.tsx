import type { ReactNode } from 'react';
import { ClipboardCopy, ExternalLink, Link2, Trash2, UserRoundPen, Zap } from 'lucide-react';
import { ContextContent, ContextItem, ContextMenu, ContextSeparator, ContextSub, ContextSubContent, ContextSubTrigger, ContextTrigger } from '@/components/ui/overlays';
import { STATUSES, type Task } from '@/domain/types';
import { useApp } from '@/store';
import { useUI } from '@/store/ui';
import { canEditTask, isSupervisor } from '@/domain/permissions';
import { openTask, taskLink } from '@/app/router';
import { copyText } from '@/lib/share';
import { toast } from '@/components/ui/toast';
import { actions, taskSummary } from '../product/taskActions';
import type { Derived } from '@/store/derived';

export function TaskContextMenu({ task, d, children }: { task: Task; d: Derived; children: ReactNode }) {
  const user = useApp((s) => s.user);
  const presentation = useApp((s) => s.presentation);
  const editable = canEditTask(user, task) && !presentation;
  const sup = isSupervisor(user) && !presentation;
  return (
    <ContextMenu>
      <ContextTrigger asChild>{children}</ContextTrigger>
      <ContextContent>
        <ContextItem onSelect={() => openTask(task.appId)}>
          <ExternalLink className="h-4 w-4" /> Open product page
        </ContextItem>
        {editable && d.next && (
          <ContextItem onSelect={() => actions.today(task, d.next!.steps)}>
            <Zap className="h-4 w-4 text-brand-500" /> {d.next.label}
          </ContextItem>
        )}
        {editable && (
          <ContextSub>
            <ContextSubTrigger>Set status…</ContextSubTrigger>
            <ContextSubContent>
              {STATUSES.map((s) => (
                <ContextItem key={s} onSelect={() => actions.status(task, s)}>
                  {s === task.status ? '✓ ' : ''}
                  {s}
                </ContextItem>
              ))}
            </ContextSubContent>
          </ContextSub>
        )}
        <ContextSeparator />
        <ContextItem
          onSelect={async () => {
            await copyText(taskSummary(task));
            toast.success('Summary copied');
          }}
        >
          <ClipboardCopy className="h-4 w-4" /> Copy summary
        </ContextItem>
        <ContextItem
          onSelect={async () => {
            await copyText(taskLink(task.appId));
            toast.success('Link copied');
          }}
        >
          <Link2 className="h-4 w-4" /> Copy link
        </ContextItem>
        {sup && (
          <>
            <ContextSeparator />
            <ContextItem onSelect={() => useUI.getState().set({ reassignFor: [task.appId] })}>
              <UserRoundPen className="h-4 w-4" /> Reassign…
            </ContextItem>
            <ContextItem
              className="text-danger"
              onSelect={() => {
                if (!window.confirm(`Delete “${task.productName}”?`)) return;
                const r = useApp.getState().deleteTask(task.appId);
                if (r.ok) toast.saved('Task deleted');
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </ContextItem>
          </>
        )}
      </ContextContent>
    </ContextMenu>
  );
}
