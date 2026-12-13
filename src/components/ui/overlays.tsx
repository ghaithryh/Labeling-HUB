import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu';
import * as ContextPrimitive from '@radix-ui/react-context-menu';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

type Side = 'center' | 'right' | 'bottom' | 'full';

const sideClasses: Record<Side, string> = {
  center:
    'left-1/2 top-1/2 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl max-h-[calc(100dvh-2rem)] data-[state=open]:animate-pop-in',
  right: 'right-0 top-0 h-[100dvh] w-full max-w-[560px] border-l data-[state=open]:animate-[slideInRight_200ms_ease-out]',
  bottom:
    'bottom-0 left-0 right-0 max-h-[88dvh] rounded-t-3xl border-t pb-[env(safe-area-inset-bottom)] data-[state=open]:animate-[slideInUp_220ms_ease-out]',
  full: 'inset-0 h-[100dvh] w-full data-[state=open]:animate-[slideInUp_200ms_ease-out]',
};

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  side?: Side;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  hideTitle?: boolean;
  bodyClassName?: string;
}

/** Dialog / drawer / bottom sheet / full-screen page — one component, chosen by `side`. */
export function Sheet({ open, onOpenChange, title, description, side = 'center', children, footer, className, hideTitle, bodyClassName }: SheetProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink-900/40 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          aria-describedby={description ? undefined : undefined}
          className={cn('fixed z-50 flex flex-col overflow-hidden border-line bg-surface shadow-pop focus:outline-none', sideClasses[side], className)}
        >
          {side === 'bottom' && <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-line-strong" aria-hidden />}
          <div className={cn('flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-4', hideTitle && 'sr-only')}>
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-base font-semibold text-fg">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 text-sm text-fg-muted">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{typeof title === 'string' ? title : 'Dialog'}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-fg-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" aria-label="Close">
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>
          <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5', bodyClassName)}>{children}</div>
          {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/60 px-5 py-3">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// ---------- Dropdown menu ----------
export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownTrigger = DropdownPrimitive.Trigger;
export function DropdownContent({ className, align = 'end', ...props }: DropdownPrimitive.DropdownMenuContentProps) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn('z-50 min-w-[200px] overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-pop data-[state=open]:animate-pop-in', className)}
        {...props}
      />
    </DropdownPrimitive.Portal>
  );
}
const itemCls =
  'relative flex min-h-9 cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-fg outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-surface-2 data-[disabled]:opacity-45';
export function DropdownItem({ className, ...props }: DropdownPrimitive.DropdownMenuItemProps) {
  return <DropdownPrimitive.Item className={cn(itemCls, className)} {...props} />;
}
export function DropdownCheckItem({ className, children, ...props }: DropdownPrimitive.DropdownMenuCheckboxItemProps) {
  return (
    <DropdownPrimitive.CheckboxItem className={cn(itemCls, 'pl-8', className)} {...props}>
      <DropdownPrimitive.ItemIndicator className="absolute left-2.5 text-brand-600">✓</DropdownPrimitive.ItemIndicator>
      {children}
    </DropdownPrimitive.CheckboxItem>
  );
}
export function DropdownLabel({ className, ...props }: DropdownPrimitive.DropdownMenuLabelProps) {
  return <DropdownPrimitive.Label className={cn('px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-fg-subtle', className)} {...props} />;
}
export function DropdownSeparator() {
  return <DropdownPrimitive.Separator className="my-1 h-px bg-line" />;
}

// ---------- Context menu (right-click on rows) ----------
export const ContextMenu = ContextPrimitive.Root;
export const ContextTrigger = ContextPrimitive.Trigger;
export function ContextContent({ className, ...props }: ContextPrimitive.ContextMenuContentProps) {
  return (
    <ContextPrimitive.Portal>
      <ContextPrimitive.Content className={cn('z-50 min-w-[220px] overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-pop data-[state=open]:animate-pop-in', className)} {...props} />
    </ContextPrimitive.Portal>
  );
}
export function ContextItem({ className, ...props }: ContextPrimitive.ContextMenuItemProps) {
  return <ContextPrimitive.Item className={cn(itemCls, className)} {...props} />;
}
export function ContextSeparator() {
  return <ContextPrimitive.Separator className="my-1 h-px bg-line" />;
}
export const ContextSub = ContextPrimitive.Sub;
export function ContextSubTrigger({ className, ...props }: ContextPrimitive.ContextMenuSubTriggerProps) {
  return <ContextPrimitive.SubTrigger className={cn(itemCls, 'data-[state=open]:bg-surface-2', className)} {...props} />;
}
export function ContextSubContent({ className, ...props }: ContextPrimitive.ContextMenuSubContentProps) {
  return (
    <ContextPrimitive.Portal>
      <ContextPrimitive.SubContent className={cn('z-50 max-h-[60vh] min-w-[180px] overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop', className)} {...props} />
    </ContextPrimitive.Portal>
  );
}

// ---------- Tooltip ----------
export const TooltipProvider = TooltipPrimitive.Provider;
export function Tooltip({ content, children, side = 'top' }: { content: React.ReactNode; children: React.ReactNode; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  if (!content) return <>{children}</>;
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-lg bg-ink-900 px-2.5 py-1.5 text-xs text-white shadow-pop data-[state=delayed-open]:animate-fade-in dark:bg-surface-3">
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

// ---------- Popover ----------
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export function PopoverContent({ className, align = 'start', ...props }: PopoverPrimitive.PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content align={align} sideOffset={6} className={cn('z-50 rounded-xl border border-line bg-surface p-3 shadow-pop data-[state=open]:animate-pop-in', className)} {...props} />
    </PopoverPrimitive.Portal>
  );
}
