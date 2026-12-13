// Date-only helpers. Dates are stored as local "YYYY-MM-DD" strings and all arithmetic is done
// in UTC on those calendar values, so time zones and DST never shift a day.
// Never use toISOString() for date-only values: it converts to UTC and can change the day.
import type { ISODate } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
}

/** Today's date in the device's local time zone. */
export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parseISO(d: ISODate): { y: number; m: number; d: number } {
  const [y, m, dd] = d.split('-').map(Number);
  return { y, m, d: dd };
}

export function isValidYMD(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isISODate(s: unknown): s is ISODate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseISO(s);
  return isValidYMD(y, m, d);
}

const DAY_MS = 86_400_000;
function utc(d: ISODate): number {
  const { y, m, d: dd } = parseISO(d);
  return Date.UTC(y, m - 1, dd);
}
function fromUtc(ms: number): ISODate {
  const dt = new Date(ms);
  return toISODate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(d: ISODate, n: number): ISODate {
  return fromUtc(utc(d) + n * DAY_MS);
}

/** b − a in calendar days. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((utc(b) - utc(a)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(d: ISODate): number {
  return new Date(utc(d)).getUTCDay();
}

/** Jordan work week: Sunday–Thursday. Friday and Saturday are the weekend. */
export function isWorkingDay(d: ISODate): boolean {
  const w = weekday(d);
  return w !== 5 && w !== 6;
}

/** Working days from a to b: counts working days in (a, b]. Negative if b < a. */
export function diffWorkingDays(a: ISODate, b: ISODate): number {
  if (a === b) return 0;
  const sign = b > a ? 1 : -1;
  const [start, end] = sign > 0 ? [a, b] : [b, a];
  const total = diffDays(start, end);
  const fullWeeks = Math.floor(total / 7);
  let count = fullWeeks * 5;
  let cur = addDays(start, fullWeeks * 7);
  while (cur < end) {
    cur = addDays(cur, 1);
    if (isWorkingDay(cur)) count++;
  }
  return sign * count;
}

export function compareISO(a?: ISODate, b?: ISODate): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? -1 : 1;
}

export function maxISO(...ds: (ISODate | undefined)[]): ISODate | undefined {
  let best: ISODate | undefined;
  for (const d of ds) if (d && (!best || d > best)) best = d;
  return best;
}

export function minISO(...ds: (ISODate | undefined)[]): ISODate | undefined {
  let best: ISODate | undefined;
  for (const d of ds) if (d && (!best || d < best)) best = d;
  return best;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_ABBR = MONTH_SHORT;

/** "13 Jul 2026" */
export function formatDate(d?: ISODate, opts: { year?: boolean } = {}): string {
  if (!d) return '';
  const { y, m, d: dd } = parseISO(d);
  return opts.year === false ? `${dd} ${MONTH_SHORT[m - 1]}` : `${dd} ${MONTH_SHORT[m - 1]} ${y}`;
}

/** "13/07/2026" — the team's Excel format */
export function formatDMY(d?: ISODate): string {
  if (!d) return '';
  const { y, m, d: dd } = parseISO(d);
  return `${pad(dd)}/${pad(m)}/${y}`;
}

export function startOfMonth(d: ISODate): ISODate {
  const { y, m } = parseISO(d);
  return toISODate(y, m, 1);
}

export function startOfWeek(d: ISODate, weekStartsOn = 0): ISODate {
  const w = weekday(d);
  return addDays(d, -((w - weekStartsOn + 7) % 7));
}

export function addMonths(d: ISODate, n: number): ISODate {
  const { y, m, d: dd } = parseISO(d);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toISODate(ny, nm, Math.min(dd, daysInMonth(ny, nm)));
}

/** Excel serial date (1900 date system) → ISO date. Timezone-free. */
export function excelSerialToISO(serial: number): ISODate | undefined {
  if (!Number.isFinite(serial) || serial < 1) return undefined;
  const whole = Math.floor(serial);
  // Excel's fake 29 Feb 1900 (serial 60): treat dates after it with the usual 1899-12-30 epoch.
  const ms = Date.UTC(1899, 11, 30) + whole * DAY_MS;
  return fromUtc(ms);
}

export function isoToExcelSerial(d: ISODate): number {
  return Math.round((utc(d) - Date.UTC(1899, 11, 30)) / DAY_MS);
}

/** Relative wording: "today", "in 3 days", "2 days ago" */
export function relativeDays(n: number): string {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export function localTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatDate(todayISO(d))}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
