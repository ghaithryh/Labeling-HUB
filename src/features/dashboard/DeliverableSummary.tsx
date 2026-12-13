// Deliverable counts by type × status. Counted per deliverable, never mixed with task counts.
import { useMemo } from 'react';
import { FileStack } from 'lucide-react';
import { flattenDeliverables, DELIVERABLE_TONE } from '@/domain/deliverables';
import { DELIVERABLE_STATUSES, DOC_KEYS, DOC_LABELS, type DeliverableStatus, type Task } from '@/domain/types';
import { DELIVERABLE_ICON } from '@/components/deliverables';
import { Card, CardHeader, TONE_CLASSES } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';

export function DeliverableSummary({ tasks }: { tasks: Task[] }) {
  const { byStatus, matrix, tracked, total } = useMemo(() => {
    const rows = flattenDeliverables(tasks);
    const byStatus = new Map<DeliverableStatus, number>();
    const matrix = new Map<string, number>();
    let tracked = 0;
    for (const { d } of rows) {
      byStatus.set(d.status, (byStatus.get(d.status) ?? 0) + 1);
      matrix.set(`${d.key}|${d.status}`, (matrix.get(`${d.key}|${d.status}`) ?? 0) + 1);
      if (!d.implied) tracked++;
    }
    return { byStatus, matrix, tracked, total: rows.length };
  }, [tasks]);
  const statuses = DELIVERABLE_STATUSES.filter((s) => byStatus.get(s));
  const types = DOC_KEYS.filter((k) => statuses.some((s) => matrix.get(`${k}|${s}`)));
  return (
    <Card className="h-full">
      <CardHeader
        title="Deliverables by status"
        subtitle={`${total} deliverables on ${tasks.length} tasks · ${tracked} tracked individually, the rest implied from task status`}
        icon={<FileStack className="h-4 w-4 text-fg-muted" />}
      />
      <div className="px-4 pb-4 pt-3 sm:px-5">
        <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Deliverables per status">
          {statuses.map((s) => {
            const Icon = DELIVERABLE_ICON[s];
            return (
              <li key={s} className={cn('inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium', TONE_CLASSES[DELIVERABLE_TONE[s]])}>
                <Icon className="h-3.5 w-3.5" aria-hidden /> {s} <strong className="tnum text-sm">{byStatus.get(s)}</strong>
              </li>
            );
          })}
        </ul>
        {types.length > 0 && (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[520px] text-xs">
              <caption className="sr-only">Deliverables by type and status</caption>
              <thead>
                <tr className="text-left text-fg-muted">
                  <th scope="col" className="py-1.5 pr-2 font-medium">Type</th>
                  {statuses.map((s) => (
                    <th key={s} scope="col" className="px-2 py-1.5 text-right font-medium">
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {types.map((k) => (
                  <tr key={k}>
                    <th scope="row" className="py-1.5 pr-2 text-left font-semibold text-fg">
                      {DOC_LABELS[k]}
                    </th>
                    {statuses.map((s) => (
                      <td key={s} className="tnum px-2 py-1.5 text-right text-fg">
                        {matrix.get(`${k}|${s}`) ?? <span className="text-fg-subtle">·</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
