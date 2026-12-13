import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';
import type { Tone } from '@/domain/stage';

export const buttonVariants = cva(
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-45 active:scale-[0.97] motion-reduce:active:scale-100',
  {
    variants: {
      variant: {
        primary: 'bg-brand-600 text-white shadow-soft hover:bg-brand-700',
        secondary: 'bg-surface-2 text-fg hover:bg-surface-3 border border-line',
        outline: 'border border-line-strong bg-surface text-fg hover:bg-surface-2',
        ghost: 'text-fg-muted hover:bg-surface-2 hover:text-fg',
        danger: 'bg-danger text-white hover:opacity-90',
        soft: 'bg-brand-500/10 text-brand-700 hover:bg-brand-500/15 dark:text-brand-300',
        link: 'text-brand-700 underline-offset-4 hover:underline dark:text-brand-300 px-0',
      },
      size: {
        xs: 'h-7 px-2 text-xs rounded-lg',
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4 text-sm',
        lg: 'h-12 px-5 text-base',
        icon: 'h-10 w-10',
        'icon-sm': 'h-8 w-8 rounded-lg',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = 'button', ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = 'Button';

const TONE_CLASSES: Record<Tone | 'danger' | 'neutral', string> = {
  green: 'bg-st-green-bg text-st-green-fg',
  pink: 'bg-st-pink-bg text-st-pink-fg',
  orange: 'bg-st-orange-bg text-st-orange-fg',
  blue: 'bg-st-blue-bg text-st-blue-fg',
  yellow: 'bg-st-yellow-bg text-st-yellow-fg',
  violet: 'bg-st-violet-bg text-st-violet-fg',
  slate: 'bg-st-slate-bg text-st-slate-fg',
  coral: 'bg-st-coral-bg text-st-coral-fg',
  danger: 'bg-danger-bg text-danger-fg',
  neutral: 'bg-surface-2 text-fg-muted border border-line',
};
const DOT_CLASSES: Record<Tone | 'danger' | 'neutral', string> = {
  green: 'bg-st-green',
  pink: 'bg-st-pink',
  orange: 'bg-st-orange',
  blue: 'bg-st-blue',
  yellow: 'bg-[#E3D400]',
  violet: 'bg-st-violet',
  slate: 'bg-st-slate',
  coral: 'bg-st-coral',
  danger: 'bg-danger',
  neutral: 'bg-fg-subtle',
};

export function Pill({
  tone = 'neutral',
  dot,
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone | 'danger' | 'neutral'; dot?: boolean }) {
  return (
    <span
      className={cn('inline-flex max-w-full items-center gap-1.5 truncate rounded-full px-2 py-0.5 text-xs font-medium leading-5', TONE_CLASSES[tone], className)}
      {...rest}
    >
      {dot && <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT_CLASSES[tone])} aria-hidden />}
      {children}
    </span>
  );
}

export function toneDot(tone: Tone | 'danger' | 'neutral') {
  return DOT_CLASSES[tone];
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl border border-line bg-surface shadow-soft', className)} {...props} />;
}

export function CardHeader({ title, subtitle, action, className, icon }: { title: React.ReactNode; subtitle?: React.ReactNode; action?: React.ReactNode; className?: string; icon?: React.ReactNode }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-4 pt-4 sm:px-5', className)}>
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
          {icon}
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-xs text-fg-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-muted',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'min-h-[84px] w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:bg-surface-2',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'h-10 w-full appearance-none rounded-xl border border-line bg-surface bg-[length:16px] bg-[right_10px_center] bg-no-repeat pl-3 pr-8 text-sm text-fg focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-muted',
      "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238090a0' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]",
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = 'Select';

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('mb-1 block text-xs font-medium text-fg-muted', className)} {...props} />;
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-surface-2 px-1.5 font-sans text-[11px] font-medium text-fg-muted', className)}>
      {children}
    </kbd>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-xl bg-surface-2', className)}>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/40 to-transparent dark:via-white/5" />
    </div>
  );
}

export function EmptyState({ icon, title, body, action, className }: { icon?: React.ReactNode; title: string; body?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      {icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-brand-500/10 text-brand-600 dark:text-brand-300">{icon}</div>}
      <p className="text-sm font-semibold text-fg">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-fg-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = 'md',
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
  className?: string;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('inline-flex rounded-xl border border-line bg-surface-2 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-[10px] px-3 font-medium text-fg-muted transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
            size === 'sm' ? 'h-7 text-xs' : 'h-8 text-sm',
            value === o.value && 'bg-surface text-fg shadow-soft',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label?: string; id?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
        checked ? 'bg-brand-600' : 'bg-line-strong',
      )}
    >
      <span className={cn('inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[22px]' : 'translate-x-0.5')} />
    </button>
  );
}

export function Checkbox({ checked, onChange, label, className, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: string; className?: string; indeterminate?: boolean }) {
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      onClick={(e) => e.stopPropagation()}
      className={cn('h-4 w-4 cursor-pointer rounded border-line-strong accent-[rgb(var(--brand-600))]', className)}
    />
  );
}

export function Stat({ label, value, hint, tone, onClick, icon, className }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'danger' | 'brand' | 'neutral' | 'success'; onClick?: () => void; icon?: React.ReactNode; className?: string }) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      onClick={onClick}
      className={cn(
        'group flex w-full min-h-[92px] flex-col justify-between rounded-2xl border border-line bg-surface p-3.5 text-left shadow-soft transition-all sm:p-4',
        onClick && 'hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:translate-y-0',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-fg-muted">
        <span className="truncate">{label}</span>
        {icon && (
          <span
            className={cn(
              'grid h-7 w-7 shrink-0 place-items-center rounded-lg',
              tone === 'danger' ? 'bg-danger-bg text-danger-fg' : tone === 'success' ? 'bg-st-green-bg text-st-green-fg' : tone === 'brand' ? 'bg-brand-500/10 text-brand-600 dark:text-brand-300' : 'bg-surface-2 text-fg-muted',
            )}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2">
        <div className={cn('tnum text-2xl font-semibold tracking-tight sm:text-[28px]', tone === 'danger' && value !== 0 ? 'text-danger' : 'text-fg')}>{value}</div>
        {hint && <div className="mt-0.5 truncate text-xs text-fg-subtle">{hint}</div>}
      </div>
    </Comp>
  );
}
