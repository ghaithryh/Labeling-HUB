// Day/month swap detector. Excel Web parsed some dates in the wrong locale, so they are stored
// as real dates with day and month swapped (e.g. 12 Jul stored as 7 Dec).
//
// Rule 1 — out of range: the date is after today, or more than 150 days before the request date.
// Rule 2 — out of order: a step is more than 14 days later than the latest date of every step
//          that comes after it (SR and PV lanes are not compared with each other).
// When swapping day and month (only possible if the day is ≤ 12) fixes the problem we suggest it,
// otherwise the date is flagged "Please check".
import { addDays, parseISO, isValidYMD, toISODate, formatDate } from '@/domain/dates';
import type { ISODate } from '@/domain/types';

export type DateFieldKey =
  | 'requestDate'
  | 'completionDate'
  | 'm.cmcReceived'
  | 'm.designRequested'
  | 'm.mockupReceived'
  | 'm.srSent'
  | 'm.pvSent'
  | 'm.srReceived'
  | 'm.pvReceived'
  | 'm.uploadRequested'
  | 'm.uploaded';

export type DateFields = Partial<Record<DateFieldKey, ISODate>>;

export interface SwapFinding {
  field: DateFieldKey;
  original: ISODate;
  suggestion?: ISODate;
  rule: 'range' | 'order';
  message: string;
}

const LEVEL: Record<Exclude<DateFieldKey, 'requestDate'>, number> = {
  'm.cmcReceived': 0,
  'm.designRequested': 1,
  'm.mockupReceived': 2,
  'm.srSent': 3,
  'm.pvSent': 3,
  'm.srReceived': 4,
  'm.pvReceived': 4,
  'm.uploadRequested': 5,
  'm.uploaded': 6,
  completionDate: 7,
};
const ORDERED = Object.keys(LEVEL) as (keyof typeof LEVEL)[];
const LANE: Partial<Record<DateFieldKey, 'sr' | 'pv'>> = {
  'm.srSent': 'sr',
  'm.srReceived': 'sr',
  'm.pvSent': 'pv',
  'm.pvReceived': 'pv',
};

export const SWAP_RANGE_DAYS = 150;
export const SWAP_ORDER_TOLERANCE = 14;

export function swapDayMonth(d: ISODate): ISODate | undefined {
  const { y, m, d: day } = parseISO(d);
  if (day > 12 || day === m) return undefined;
  if (!isValidYMD(y, day, m)) return undefined;
  return toISODate(y, day, m);
}

/** True if `b` comes after `a` in the workflow (lanes respected). */
function isAfter(a: keyof typeof LEVEL, b: keyof typeof LEVEL): boolean {
  if (LEVEL[b] <= LEVEL[a]) return false;
  const la = LANE[a];
  const lb = LANE[b];
  if (la && lb && la !== lb) return false;
  return true;
}

export function detectDateSwaps(fields: DateFields, today: ISODate): SwapFinding[] {
  const findings: SwapFinding[] = [];
  const req = fields.requestDate;
  const earliest = req ? addDays(req, -SWAP_RANGE_DAYS) : undefined;
  const inRange = (d: ISODate, isRequest = false) => d <= today && (isRequest || !earliest || d >= earliest);

  // Effective dates used for ordering (rule-1 suggestions replace bad values).
  const eff: DateFields = { ...fields };
  const flagged = new Set<DateFieldKey>();

  // Rule 1 — out of range
  for (const key of ['requestDate', ...ORDERED] as DateFieldKey[]) {
    const d = fields[key];
    if (!d) continue;
    const isRequest = key === 'requestDate';
    if (inRange(d, isRequest)) continue;
    const swapped = swapDayMonth(d);
    const why = d > today ? 'is in the future' : `is more than ${SWAP_RANGE_DAYS} days before the request date`;
    flagged.add(key);
    if (swapped && inRange(swapped, isRequest)) {
      findings.push({
        field: key,
        original: d,
        suggestion: swapped,
        rule: 'range',
        message: `${formatDate(d)} ${why}; day and month look swapped.`,
      });
      eff[key] = swapped;
    } else {
      findings.push({ field: key, original: d, rule: 'range', message: `${formatDate(d)} ${why}. Please check.` });
      delete eff[key];
    }
  }

  // Rule 2 — out of order
  for (const key of ORDERED) {
    if (flagged.has(key)) continue;
    const d = eff[key];
    if (!d) continue;
    const later = ORDERED.filter((k) => isAfter(key, k) && eff[k]).map((k) => eff[k]!);
    if (!later.length) continue;
    const maxLater = later.reduce((a, b) => (a > b ? a : b));
    if (d <= addDays(maxLater, SWAP_ORDER_TOLERANCE)) continue;
    const earlier = ORDERED.filter((k) => isAfter(k, key) && eff[k] && !flagged.has(k)).map((k) => eff[k]!);
    const maxEarlier = earlier.length ? earlier.reduce((a, b) => (a > b ? a : b)) : undefined;
    const swapped = swapDayMonth(d);
    const fixes =
      swapped &&
      swapped <= addDays(maxLater, SWAP_ORDER_TOLERANCE) &&
      (!maxEarlier || swapped >= addDays(maxEarlier, -SWAP_ORDER_TOLERANCE)) &&
      inRange(swapped);
    flagged.add(key);
    if (fixes) {
      findings.push({
        field: key,
        original: d,
        suggestion: swapped,
        rule: 'order',
        message: `${formatDate(d)} is after the following steps (latest ${formatDate(maxLater)}); day and month look swapped.`,
      });
      eff[key] = swapped;
    } else {
      findings.push({
        field: key,
        original: d,
        rule: 'order',
        message: `${formatDate(d)} is more than ${SWAP_ORDER_TOLERANCE} days after the following steps (latest ${formatDate(maxLater)}). Please check.`,
      });
    }
  }
  return findings;
}
