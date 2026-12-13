import { formatDate } from '@/domain/dates';

/** Human-readable rendering of any task field value (dates, steps, lists, notes). */
export function fmtValue(v: unknown): string {
  if (v == null || v === '') return '—';
  if (Array.isArray(v)) return v.length ? (v.every((x) => typeof x === 'string') ? v.join(', ') : `${v.length} item(s)`) : '—';
  if (typeof v === 'object') {
    const o = v as { date?: string; tag?: string; text?: string };
    if (o.date) return formatDate(o.date);
    if (o.tag) return o.tag;
    if (o.text) return `“${o.text.slice(0, 60)}”`;
    return JSON.stringify(v).slice(0, 60);
  }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return formatDate(v);
  return String(v);
}

export function formatBytes(n?: number): string {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${formatDate(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}
