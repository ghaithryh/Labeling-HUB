// Duplicate detection for new requests (in-app form today; the backend intake endpoint and the
// Microsoft Forms flow use the same rules). Never merges or deletes: it only warns.
import type { Task } from './types';

/** Normalise a product name: case, spacing, "50mg" vs "50 mg", "5ml" vs "5 ml", punctuation. */
export function normalizeProduct(name: string): string {
  return name
    .toLowerCase()
    .replace(/[ \s]+/g, ' ')
    .replace(/(\d)\s*(mg|g|mcg|µg|ml|iu|%)\b/g, '$1$2')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^a-z0-9.%/ ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCountry(c: string): string {
  return c.trim().toLowerCase();
}

export interface DuplicateCandidate {
  productName: string;
  countries: string[];
  submissionType?: string;
}

export interface DuplicateMatch {
  task: Task;
  level: 'duplicate' | 'possible';
  reason: string;
  sharedCountries: string[];
}

/**
 * - duplicate: same product (normalised), same submission type, at least one shared country, task not finished-dropped.
 * - possible: same product and a shared country (different type), or same product + type with no country overlap.
 */
export function findDuplicates(c: DuplicateCandidate, tasks: Task[], ignoreAppId?: string): DuplicateMatch[] {
  const p = normalizeProduct(c.productName);
  if (!p) return [];
  const countries = new Set(c.countries.map(normalizeCountry));
  const type = (c.submissionType ?? '').trim().toLowerCase();
  const out: DuplicateMatch[] = [];
  for (const t of tasks) {
    if (t.appId === ignoreAppId) continue;
    if (normalizeProduct(t.productName) !== p) continue;
    const shared = t.countries.filter((x) => countries.has(normalizeCountry(x)));
    const sameType = !!type && t.submissionType.trim().toLowerCase() === type;
    if (shared.length && sameType) out.push({ task: t, level: 'duplicate', reason: `Same product, type and ${shared.join(', ')}`, sharedCountries: shared });
    else if (shared.length) out.push({ task: t, level: 'possible', reason: `Same product and ${shared.join(', ')} (type: ${t.submissionType || '—'})`, sharedCountries: shared });
    else if (sameType) out.push({ task: t, level: 'possible', reason: `Same product and type, other countries (${t.countries.join(', ') || '—'})`, sharedCountries: [] });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'duplicate' ? -1 : 1));
}
