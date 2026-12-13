// Parsing of date cells: Excel serials, and dates typed as text in the team's formats.
// Slash and dot dates are ALWAYS read as day/month (MENA convention).
import { daysInMonth, excelSerialToISO, isValidYMD, toISODate } from '@/domain/dates';
import type { ISODate, Tag } from '@/domain/types';

export type DateParse =
  | { kind: 'empty' }
  | { kind: 'date'; date: ISODate; fromText?: string }
  | { kind: 'tag'; tag: Tag; fromText: string }
  | { kind: 'invalid'; raw: string; suggestion?: ISODate; reason: string }
  | { kind: 'unparsed'; raw: string };

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

const TAG_MAP: Record<string, Tag> = {
  na: 'NA',
  'n/a': 'NA',
  'not applicable': 'NA',
  'not required': 'NA',
  unified: 'Unified',
  dl: 'DL',
  'on hold': 'On hold',
  'on-hold': 'On hold',
  onhold: 'On hold',
};

export function parseTag(s: string): Tag | undefined {
  return TAG_MAP[s.trim().toLowerCase().replace(/\s+/g, ' ')];
}

function fullYear(y: number): number {
  return y < 100 ? 2000 + y : y;
}

function build(y: number, m: number, d: number, raw: string): DateParse {
  if (m < 1 || m > 12 || d < 1 || d > 31) return { kind: 'unparsed', raw };
  if (!isValidYMD(y, m, d)) {
    return {
      kind: 'invalid',
      raw,
      suggestion: toISODate(y, m, Math.min(d, daysInMonth(y, m))),
      reason: `${raw} is not a real date`,
    };
  }
  return { kind: 'date', date: toISODate(y, m, d), fromText: raw };
}

export function parseDateText(input: string, planYear: number): DateParse {
  const raw = input.trim();
  if (!raw) return { kind: 'empty' };
  let mt: RegExpMatchArray | null;
  // 2026-07-13 (ISO)
  if ((mt = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return build(+mt[1], +mt[2], +mt[3], raw);
  // 13/7/2026, 13.07.2026, 13-07-2026, 13/7/26
  if ((mt = raw.match(/^(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{2}|\d{4})$/)))
    return build(fullYear(+mt[3]), +mt[2], +mt[1], raw);
  // 13/7 or 13.7 → plan year
  if ((mt = raw.match(/^(\d{1,2})\s*[/.]\s*(\d{1,2})$/))) return build(planYear, +mt[2], +mt[1], raw);
  // 29-Oct-2026, 29 Oct 2026, 29-October-26
  if ((mt = raw.match(/^(\d{1,2})[\s\-./]*([A-Za-z]{3,9})[\s\-./,]*(\d{2}|\d{4})?$/))) {
    const mo = MONTHS[mt[2].toLowerCase()];
    if (mo) return build(mt[3] ? fullYear(+mt[3]) : planYear, mo, +mt[1], raw);
  }
  // Oct 29, 2026
  if ((mt = raw.match(/^([A-Za-z]{3,9})[\s\-.]+(\d{1,2}),?[\s\-.]+(\d{4})$/))) {
    const mo = MONTHS[mt[1].toLowerCase()];
    if (mo) return build(+mt[3], mo, +mt[2], raw);
  }
  return { kind: 'unparsed', raw };
}

/** Parse a raw cell value (number serial, Date, or text) into a date. */
export function parseDateCell(v: unknown, planYear: number, allowTags = false): DateParse {
  if (v == null) return { kind: 'empty' };
  if (typeof v === 'number') {
    const d = excelSerialToISO(v);
    return d ? { kind: 'date', date: d } : { kind: 'unparsed', raw: String(v) };
  }
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return { kind: 'unparsed', raw: String(v) };
    return { kind: 'date', date: toISODate(v.getFullYear(), v.getMonth() + 1, v.getDate()) };
  }
  const s = String(v);
  if (!s.trim()) return { kind: 'empty' };
  if (allowTags) {
    const tag = parseTag(s);
    if (tag) return { kind: 'tag', tag, fromText: s.trim() };
  }
  return parseDateText(s, planYear);
}
