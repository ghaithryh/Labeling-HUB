import { describe, expect, it } from 'vitest';
import { SUBMISSION_TYPES, validateRequest } from '@/sync/intake';

describe('request intake validation (form, API and Microsoft Forms)', () => {
  it('accepts a valid request and canonicalises controlled values', () => {
    const r = validateRequest({ productName: '  Zentrovax  20 mg Tablets ', countries: 'jordan, KSA; Iraq, Jordan', submissionType: 'artworks update', raDivision: 'maintenance-branded', deadline: '2027-01-15', docs: { spc: 1, box: '2' } }, '2026-12-13');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.productName).toBe('Zentrovax 20 mg Tablets');
    expect(r.value.submissionType).toBe('Artwork update');
    expect(r.value.raDivision).toBe('Maintenance-Branded');
    expect(r.value.docs.spc).toBe(1);
    expect(r.value.docs.box).toBe(2);
    expect(r.value.countries).toEqual(['Jordan', 'Saudi Arabia', 'Iraq']);
  });
  it('rejects values outside the controlled lists with clear messages', () => {
    const r = validateRequest({ productName: 'X', countries: 'Atlantis', submissionType: 'Something new', raDivision: 'Branded', deadline: '15/01/2027', docs: { spc: -1 } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.join('\n')).toMatch(/Product name/);
    expect(r.problems.join('\n')).toMatch(/Atlantis/);
    expect(r.problems.join('\n')).toMatch(/Something new/);
    expect(r.problems.join('\n')).toMatch(/RA division/);
    expect(r.problems.join('\n')).toMatch(/YYYY-MM-DD/);
    expect(r.problems.join('\n')).toMatch(/Quantity/);
  });
  it('rejects past deadlines and missing required fields', () => {
    const r = validateRequest({ productName: 'Valid name', countries: [], submissionType: '', deadline: '2026-01-01' }, '2026-12-13');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toContain('At least one country is required.');
    expect(r.problems).toContain('Submission type is required.');
    expect(r.problems).toContain('Deadline is in the past.');
  });
  it('offers a de-duplicated controlled type list', () => {
    expect(new Set(SUBMISSION_TYPES).size).toBe(SUBMISSION_TYPES.length);
    expect(SUBMISSION_TYPES).toContain('Artwork update');
  });
});
