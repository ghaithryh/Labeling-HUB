// Validation for new labeling requests, shared by the in-app form, the backend intake endpoint
// and the Microsoft Forms → Power Automate flow (docs/M365-INTEGRATION.md §Forms). Controlled
// lists come from the domain so every channel accepts exactly the same values.
import { COUNTRY_ALIASES, KNOWN_COUNTRIES, SUBMISSION_TYPE_ALIASES, aliasKey } from '@/data/import/aliases';
import { DOC_KEYS, RA_DIVISIONS, emptyDocs, type Docs, type RADivision } from '@/domain/types';
import { isISODate } from '@/domain/dates';

/** Controlled submission types offered in the form (canonical values of the importer's aliases). */
export const SUBMISSION_TYPES: readonly string[] = [...new Set(Object.values(SUBMISSION_TYPE_ALIASES))].sort();

export interface RequestInput {
  productName?: unknown;
  countries?: unknown;
  submissionType?: unknown;
  raDivision?: unknown;
  deadline?: unknown;
  notes?: unknown;
  docs?: unknown;
  /** 'forms' when posted by Power Automate. */
  source?: unknown;
}

export interface ValidRequest {
  productName: string;
  countries: string[];
  submissionType: string;
  raDivision?: RADivision;
  deadline?: string;
  notes?: string;
  docs: Docs;
}

export type ValidationResult = { ok: true; value: ValidRequest } | { ok: false; problems: string[] };

const str = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

export function validateRequest(input: RequestInput, today?: string): ValidationResult {
  const problems: string[] = [];
  const productName = str(input.productName);
  if (productName.length < 3) problems.push('Product name is required (at least 3 characters).');
  if (productName.length > 200) problems.push('Product name is too long.');

  const rawCountries = Array.isArray(input.countries) ? input.countries.map(str) : str(input.countries).split(/[,;]+/).map((c) => c.trim());
  const countries: string[] = [];
  for (const c of rawCountries.filter(Boolean)) {
    const canon = COUNTRY_ALIASES[aliasKey(c)] ?? c;
    const known = KNOWN_COUNTRIES.find((k) => aliasKey(k) === aliasKey(canon));
    if (known) {
      if (!countries.includes(known)) countries.push(known);
    } else problems.push(`Country "${c}" is not in the controlled list.`);
  }
  if (!countries.length) problems.push('At least one country is required.');

  const st = str(input.submissionType);
  const submissionType = SUBMISSION_TYPE_ALIASES[aliasKey(st)] ?? SUBMISSION_TYPES.find((t) => aliasKey(t) === aliasKey(st));
  if (!submissionType) problems.push(st ? `Submission type "${st}" is not in the controlled list.` : 'Submission type is required.');

  const div = str(input.raDivision);
  const raDivision = div ? RA_DIVISIONS.find((d) => aliasKey(d) === aliasKey(div)) : undefined;
  if (div && !raDivision) problems.push(`RA division "${div}" is not in the controlled list.`);

  const deadline = str(input.deadline) || undefined;
  if (deadline && !isISODate(deadline)) problems.push('Deadline must be a date (YYYY-MM-DD).');
  else if (deadline && today && deadline < today) problems.push('Deadline is in the past.');

  const docs = emptyDocs();
  if (input.docs && typeof input.docs === 'object') {
    for (const k of DOC_KEYS) {
      const n = Number((input.docs as Record<string, unknown>)[k] ?? 0);
      if (!Number.isInteger(n) || n < 0 || n > 999) problems.push(`Quantity for ${k} must be a whole number 0–999.`);
      else docs[k] = n;
    }
  }

  const notes = str(input.notes).slice(0, 2000) || undefined;
  if (problems.length) return { ok: false, problems };
  return { ok: true, value: { productName, countries, submissionType: submissionType!, raDivision, deadline, notes, docs } };
}
