// Minimal RFC 5545 calendar for Outlook: one all-day event per deadline.
import { addDays } from '@/domain/dates';
import type { Task } from '@/domain/types';

function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}

export function buildICS(tasks: Task[], calName: string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Labeling Hub//Phase 1//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(calName)}`];
  for (const t of tasks) {
    if (!t.deadline) continue;
    const start = t.deadline.replace(/-/g, '');
    const end = addDays(t.deadline, 1).replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${t.appId}-deadline@labeling-hub`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      fold(`SUMMARY:${esc(`Deadline: ${t.productName} (${t.countries.join(', ')})`)}`),
      fold(`DESCRIPTION:${esc(`${t.submissionType} · status ${t.status}${t.raPerson ? ` · RA ${t.raPerson}` : ''}`)}`),
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      'DESCRIPTION:Labeling deadline tomorrow',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
