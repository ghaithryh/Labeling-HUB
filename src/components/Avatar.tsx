import { cn } from '@/lib/cn';
import { SUPERVISOR, type User } from '@/domain/types';

const COLORS: Record<string, string> = {
  Majd: 'bg-[#E8F0FE] text-[#1A56DB] dark:bg-[#1A2F57] dark:text-[#9DBBFF]',
  Eyad: 'bg-[#E6F6EC] text-[#1C7C43] dark:bg-[#15392A] dark:text-[#86D9A6]',
  Ghaith: 'bg-[#FFE9E8] text-[#B8312C] dark:bg-[#47201F] dark:text-[#FF9E9A]',
  Joseph: 'bg-[#F3E8FF] text-[#7E22CE] dark:bg-[#33204D] dark:text-[#D2B0FF]',
  Dania: 'bg-[#FFF4E0] text-[#A15C00] dark:bg-[#3D2C10] dark:text-[#FFC970]',
  [SUPERVISOR]: 'bg-ink-800 text-white dark:bg-[#2C3A5C]',
};

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function shortName(u: User | string): string {
  return u === SUPERVISOR ? 'Jomana' : u;
}

export function Avatar({ name, size = 'md', className, ring }: { name?: string; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; className?: string; ring?: boolean }) {
  const sz = { xs: 'h-5 w-5 text-[9px]', sm: 'h-7 w-7 text-[11px]', md: 'h-9 w-9 text-xs', lg: 'h-12 w-12 text-sm', xl: 'h-16 w-16 text-lg' }[size];
  if (!name) return <span className={cn('inline-grid shrink-0 place-items-center rounded-full bg-surface-3 text-fg-subtle', sz, className)}>?</span>;
  return (
    <span
      aria-hidden
      title={name}
      className={cn('inline-grid shrink-0 select-none place-items-center rounded-full font-semibold', COLORS[name] ?? 'bg-surface-3 text-fg', sz, ring && 'ring-2 ring-surface', className)}
    >
      {initials(name)}
    </span>
  );
}
