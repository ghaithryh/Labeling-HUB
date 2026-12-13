import { Skeleton } from '@/components/ui/primitives';

export const DASHBOARD_VIEWS_FALLBACK = (
  <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-4">
    {Array.from({ length: 8 }, (_, i) => (
      <Skeleton key={i} className={i < 4 ? 'h-24' : 'h-64 lg:col-span-2'} />
    ))}
  </div>
);
