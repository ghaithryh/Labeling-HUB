// App-only data (review-round history, the notes thread) is written into the Comments / Notes
// cells as readable text blocks on export, and parsed back on import, so nothing is lost when
// the plan travels as an .xlsx file.
import { formatDMY, isISODate, toISODate } from '@/domain/dates';
import {
  MILESTONES,
  MILESTONE_SHORT,
  isTag,
  isUser,
  type Cycle,
  type MilestoneKey,
  type Milestones,
  type ThreadEntry,
  type User,
} from '@/domain/types';
import { hashString } from './appId';

export const ROUNDS_MARKER = '[Review rounds — Labeling Hub]';
export const NOTES_MARKER = '[Notes — Labeling Hub]';

const pad = (n: number) => String(n).padStart(2, '0');
const SHORT_TO_KEY = Object.fromEntries(MILESTONES.map((k) => [MILESTONE_SHORT[k].toLowerCase(), k])) as Record<
  string,
  MilestoneKey
>;

function dmyToISO(s: string): string | undefined {
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return undefined;
  const iso = toISODate(+m[3], +m[2], +m[1]);
  return isISODate(iso) ? iso : undefined;
}

export function encodeCycles(cycles: Cycle[]): string {
  return cycles
    .map((c) => {
      const parts = MILESTONES.filter((k) => c.m[k]).map((k) => {
        const s = c.m[k]!;
        return `${MILESTONE_SHORT[k]} ${s.date ? formatDMY(s.date) : s.tag}`;
      });
      return `Round ${c.round} (archived ${formatDMY(c.archivedAt)} by ${c.by}): ${parts.join('; ') || '—'}`;
    })
    .join('\n');
}

export function decodeCycles(block: string): Cycle[] {
  const out: Cycle[] = [];
  for (const line of block.split('\n')) {
    const mt = line.trim().match(/^Round (\d+) \(archived (\d{2}\/\d{2}\/\d{4}) by ([^)]+)\):\s*(.*)$/);
    if (!mt) continue;
    const by = mt[3].trim();
    const m: Milestones = {};
    for (const part of mt[4].split(';')) {
      const p = part.trim();
      if (!p || p === '—') continue;
      if (p.toLowerCase().endsWith(' on hold')) {
        const k2 = SHORT_TO_KEY[p.slice(0, -' on hold'.length).toLowerCase()];
        if (k2) m[k2] = { tag: 'On hold' };
        continue;
      }
      const idx = p.lastIndexOf(' ');
      const label = p.slice(0, idx).toLowerCase();
      const val = p.slice(idx + 1);
      const key = SHORT_TO_KEY[label];
      if (!key) continue;
      const iso = dmyToISO(val);
      if (iso) m[key] = { date: iso };
      else if (isTag(val)) m[key] = { tag: val };
    }
    out.push({ round: +mt[1], archivedAt: dmyToISO(mt[2]) ?? mt[2], by: (isUser(by) ? by : 'Jomana Al Jazara') as User, m });
  }
  return out;
}

function localStamp(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function encodeThread(thread: ThreadEntry[]): string {
  return thread.map((t) => `${localStamp(t.at)} · ${t.by}: ${t.text.replace(/\r?\n/g, ' ↵ ')}`).join('\n');
}

export function decodeThread(block: string): ThreadEntry[] {
  const out: ThreadEntry[] = [];
  for (const line of block.split('\n')) {
    const mt = line.trim().match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) · ([^:]+): (.*)$/);
    if (!mt) continue;
    const by = mt[6].trim();
    if (!isUser(by)) continue;
    const at = new Date(+mt[1], +mt[2] - 1, +mt[3], +mt[4], +mt[5]).toISOString();
    const text = mt[7].replace(/ ↵ /g, '\n');
    out.push({ id: 'n_' + hashString(`${by}|${at}|${text}`), by, at, text });
  }
  return out;
}

/** Splits "original text\n\n[marker]\nblock" into its parts. */
export function splitBlock(text: string | undefined, marker: string): { text?: string; block?: string } {
  if (!text) return { text };
  const i = text.indexOf(marker);
  if (i < 0) return { text };
  const before = text.slice(0, i).replace(/\s+$/, '');
  const block = text.slice(i + marker.length).replace(/^\s*\n/, '');
  return { text: before || undefined, block };
}

export function joinBlock(text: string | undefined, marker: string, block: string): string | undefined {
  if (!block) return text;
  return `${text ? text + '\n\n' : ''}${marker}\n${block}`;
}
