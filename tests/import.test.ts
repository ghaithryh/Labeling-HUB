import { describe, expect, it } from 'vitest';
import { importFixture } from './helpers';
import { deriveRaAliases } from '@/data/import/aliases';
import { parseDateText } from '@/data/import/dates';
import {
  cleanLine,
  normalizeCountry,
  normalizeDivision,
  normalizeRaPerson,
  normalizeStatus,
  normalizeSubmissionType,
  parseMonth,
  splitCountries,
} from '@/data/import/clean';

describe('cleaning helpers', () => {
  it('treats non-breaking and whitespace-only strings as empty', () => {
    expect(cleanLine(' ')).toBeUndefined();
    expect(cleanLine('   ')).toBeUndefined();
    expect(cleanLine('Yemen ')).toBe('Yemen');
    expect(cleanLine('UAE  ')).toBe('UAE');
    expect(cleanLine('a  b')).toBe('a b');
  });

  it('fixes countries and splits multi-country cells', () => {
    expect(normalizeCountry('Kuwit')).toBe('Kuwait');
    expect(normalizeCountry('kuwait')).toBe('Kuwait');
    expect(splitCountries('Kuwait,Oman,Qatar, Bahrain')).toEqual(['Kuwait', 'Oman', 'Qatar', 'Bahrain']);
    expect(splitCountries('Iraq , Lebanon')).toEqual(['Iraq', 'Lebanon']);
  });

  it('normalises submission types without over-merging', () => {
    expect(normalizeSubmissionType('New Submission')).toBe('New submission');
    expect(normalizeSubmissionType('QR Code addition')).toBe('QR code addition');
    expect(normalizeSubmissionType('Artworks Update')).toBe('Artwork update');
    expect(normalizeSubmissionType('Artworks update')).toBe('Artwork update');
    expect(normalizeSubmissionType('Artwork Update')).toBe('Artwork update');
    expect(normalizeSubmissionType('PIL Update')).toBe('PIL update');
    expect(normalizeSubmissionType('PIL Saftey update')).toBe('PIL safety update');
    expect(normalizeSubmissionType('Dimensions update')).toBe('Dimension change');
    expect(normalizeSubmissionType('DL')).toBe('DL');
    expect(normalizeSubmissionType('Renewal')).toBe('Renewal');
  });

  it('normalises divisions, statuses and RA people', () => {
    expect(normalizeDivision('New Submission -Branded')).toBe('New Submission-Branded');
    expect(normalizeDivision('Branded')).toBeUndefined();
    expect(normalizeStatus('In process')).toBe('In-Process');
    expect(normalizeStatus('Completed - Dropped')).toBe('Completed - Dropped');
    // Fictional names only — real names never go in the repository.
    expect(normalizeRaPerson('Tareq Mansour')).toBe('Tariq Mansour');
    expect(normalizeRaPerson('Faris-Odeh')).toBe('Faris Odeh');
    expect(normalizeRaPerson('Leen Khoury / Faris Odeh')).toBe('Leen Khoury / Faris Odeh');
  });

  it('derives RA name variants from the workbook itself', () => {
    const d = deriveRaAliases(['Nadia Farouk', 'Nadia Farouk', 'nadia farouk', 'Nadia', 'Nadia F.', 'Samer-Qasem', 'Samer Qasem', 'Samer Qasem', 'Samer K.Qasem', 'Ali', 'Ali Tamer', 'Ali Bakr', 'Hiba A / Ola B']);
    expect(normalizeRaPerson('nadia farouk', d)).toBe('Nadia Farouk');
    expect(normalizeRaPerson('Nadia', d)).toBe('Nadia Farouk');
    expect(normalizeRaPerson('Nadia F.', d)).toBe('Nadia Farouk');
    expect(normalizeRaPerson('Samer-Qasem', d)).toBe('Samer Qasem');
    expect(normalizeRaPerson('Samer K.Qasem', d)).toBe('Samer Qasem');
    // Ambiguous first name: left as written
    expect(normalizeRaPerson('Ali', d)).toBe('Ali');
    expect(normalizeRaPerson('Hiba A / Ola B', d)).toBe('Hiba A / Ola B');
  });

  it('parses months', () => {
    expect(parseMonth('9 (September)')).toBe(9);
    expect(parseMonth(12)).toBe(12);
    expect(parseMonth('July')).toBe(7);
    expect(parseMonth('abc')).toBeUndefined();
  });

  it('reads text dates as day/month', () => {
    expect(parseDateText('13/7', 2026)).toMatchObject({ kind: 'date', date: '2026-07-13' });
    expect(parseDateText('19/08/2026', 2026)).toMatchObject({ kind: 'date', date: '2026-08-19' });
    expect(parseDateText('26.10.2026', 2026)).toMatchObject({ kind: 'date', date: '2026-10-26' });
    expect(parseDateText('29-Oct-2026', 2026)).toMatchObject({ kind: 'date', date: '2026-10-29' });
    expect(parseDateText('03/04/2026', 2026)).toMatchObject({ kind: 'date', date: '2026-04-03' });
    expect(parseDateText('31-Sep-2026', 2026)).toMatchObject({ kind: 'invalid', suggestion: '2026-09-30' });
    expect(parseDateText('sent by email', 2026)).toMatchObject({ kind: 'unparsed' });
  });
});

describe('importing the sample workbook', () => {
  const { tasks, report } = importFixture();
  const fixKey = (cat: string, from: string) => report.autoFixes.find((f) => f.category === cat && f.from.includes(from));

  it('loads every row with a product name and reports rows without one', () => {
    expect(tasks).toHaveLength(300);
    expect(report.skippedRows).toHaveLength(2);
    expect(new Set(tasks.map((t) => t.appId)).size).toBe(300);
  });

  it('auto-fixes every planted quirk', () => {
    expect(fixKey('Country spelling', 'Kuwit')).toBeTruthy();
    expect(fixKey('Country spelling', 'kuwait')).toBeTruthy();
    expect(fixKey('Country list spacing', 'Kuwait,Oman')).toBeTruthy();
    expect(fixKey('Country list spacing', 'Iraq , Lebanon')).toBeTruthy();
    expect(fixKey('Submission type', 'New Submission')?.count).toBe(30);
    expect(fixKey('Submission type', 'QR Code addition')?.count).toBe(20);
    for (const v of ['Artwork Update', 'Artworks update', 'Artworks Update', 'PIL Update', 'PIL Saftey update', 'Dimensions update'])
      expect(fixKey('Submission type', v), v).toBeTruthy();
    expect(fixKey('RA division', 'New Submission -Branded')).toBeTruthy();
    expect(fixKey('Status spelling', 'In process')).toBeTruthy();
    expect(fixKey('RA person alias', 'Rana')).toBeTruthy();
    for (const t of ['13/7', '14/7', '15/7', '16/7', '19/08/2026', '26.10.2026', '29-Oct-2026'])
      expect(fixKey('Date typed as text', t), t).toBeTruthy();
    expect(fixKey('Tag casing', 'unified')).toBeTruthy();
    expect(fixKey('Tag casing', 'on hold')).toBeTruthy();
    expect(report.autoFixes.find((f) => f.category === 'Blank cell cleared' && f.column === 'JL')).toBeTruthy();
    expect(report.autoFixes.find((f) => f.category === 'Blank cell cleared' && f.column === 'TF')).toBeTruthy();
    expect(report.autoFixes.find((f) => f.category === 'Extra spaces trimmed' && f.column === 'Country')).toBeTruthy();
  });

  it('keeps combined RA names as written and maps tags', () => {
    expect(tasks.some((t) => t.raPerson === 'Leen Khoury / Faris Odeh')).toBe(true);
    expect(tasks.filter((t) => t.m.cmcReceived?.tag === 'DL')).toHaveLength(12);
    const unified = tasks.filter((t) => t.m.designRequested?.tag === 'Unified' || t.m.mockupReceived?.tag === 'Unified');
    expect(unified).toHaveLength(12);
    expect(tasks.filter((t) => Object.values(t.m).some((s) => s?.tag === 'On hold'))).toHaveLength(1);
    expect(tasks.some((t) => t.countries.join('|') === 'Kuwait|Oman|Qatar|Bahrain')).toBe(true);
  });

  it('sends uncertain values to the review queue', () => {
    const kinds = (k: string) => report.review.filter((r) => r.kind === k);
    const invalid = kinds('invalid-date')[0];
    expect(invalid.original).toBe('31-Sep-2026');
    expect(invalid.suggestion).toBe('2026-09-30');
    const divisions = kinds('division');
    expect(divisions).toHaveLength(2);
    expect(divisions.every((d) => d.suggestion === 'Maintenance-Branded')).toBe(true);
    expect(kinds('assignee').map((r) => r.original)).toContain('Rami');
    expect(kinds('missing-deadline').length).toBeGreaterThanOrEqual(2);
    expect(kinds('unparsed').map((r) => r.original).sort()).toEqual(['2 (EN+AR)', 'sent by email']);
  });

  it('never silently drops data: unknown values live in task.raw', () => {
    const rami = tasks.find((t) => t.raw?.assignee === 'Rami');
    expect(rami).toBeTruthy();
    expect(tasks.some((t) => t.raw?.completionDate === '31-Sep-2026')).toBe(true);
    expect(tasks.some((t) => t.raw?.['m.srReceived'] === 'sent by email')).toBe(true);
  });

  it('matches the planted day/month swaps with the right suggestions', () => {
    const swaps = report.review.filter((r) => r.kind === 'swap');
    const sug = (field: string, original: string) =>
      swaps.find((s) => s.field === field && s.original === original)?.suggestion as { date?: string } | string | undefined;
    expect(sug('m.designRequested', '7 Dec 2026')).toEqual({ date: '2026-07-12' });
    expect(sug('m.cmcReceived', '5 Oct 2026')).toEqual({ date: '2026-05-10' });
    expect(sug('m.srSent', '10 Dec 2026')).toEqual({ date: '2026-10-12' });
    expect(sug('m.pvSent', '10 Dec 2026')).toEqual({ date: '2026-10-12' });
    expect(sug('m.cmcReceived', '11 May 2026')).toEqual({ date: '2026-11-05' });
    expect(sug('m.uploaded', '8 Nov 2026')).toEqual({ date: '2026-08-11' });
    // Two "please check" items without a suggestion
    expect(swaps.filter((s) => !s.suggestion)).toHaveLength(2);
    // Nothing else is flagged — normal dates are left alone
    expect(swaps).toHaveLength(8);
  });
});
