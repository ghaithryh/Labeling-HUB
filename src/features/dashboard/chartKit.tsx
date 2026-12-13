// Shared chart styling. Colours are validated (see dataviz checks): categorical slots 1–3 for
// the Design / SR / PV trend lines, and a status trio for workload (completed / active / overdue).
// Light and dark steps are selected separately, not auto-flipped.
import { useEffect, useState } from 'react';

export interface ChartColors {
  design: string;
  sr: string;
  pv: string;
  completed: string;
  active: string;
  overdue: string;
  single: string;
  muted: string;
  grid: string;
  axis: string;
  text: string;
  surface: string;
}

const LIGHT: ChartColors = {
  design: '#257de0',
  sr: '#f47230',
  pv: '#00b894',
  completed: '#008a17',
  active: '#257de0',
  overdue: '#ec4647',
  single: '#FF5C57',
  muted: '#B8C2D1',
  grid: '#E9EDF2',
  axis: '#5C687C',
  text: '#161E30',
  surface: '#FFFFFF',
};
const DARK: ChartColors = {
  design: '#338ced',
  sr: '#e76624',
  pv: '#00a888',
  completed: '#0aac23',
  active: '#338ced',
  overdue: '#eb6263',
  single: '#FF7A75',
  muted: '#384766',
  grid: '#212C44',
  axis: '#A0ADC2',
  text: '#E8EDF5',
  surface: '#121929',
};

export function useChartColors(): ChartColors {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return dark ? DARK : LIGHT;
}

export function axisProps(c: ChartColors) {
  return {
    tick: { fill: c.axis, fontSize: 11 },
    axisLine: false as const,
    tickLine: false as const,
  };
}

/** Tooltip in text tokens; the coloured swatch carries identity. */
interface TooltipEntry {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string | null;
  color?: string;
}

export function ChartTooltip({ active, payload, label, unit }: { active?: boolean; payload?: readonly TooltipEntry[]; label?: string | number; unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-pop">
      {label != null && <p className="mb-1 font-semibold text-fg">{label}</p>}
      <ul className="space-y-0.5">
        {payload.map((p: TooltipEntry) => (
          <li key={String(p.dataKey)} className="flex items-center gap-2 text-fg-muted">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
            <span className="flex-1">{p.name}</span>
            <span className="tnum font-semibold text-fg">
              {p.value == null ? '—' : p.value}
              {unit && p.value != null ? unit : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
