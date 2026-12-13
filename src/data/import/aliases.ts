// Editable cleaning dictionaries used by the importer.
// Keys are matched case-insensitively after trimming and collapsing spaces.
// Add a line here whenever a new spelling shows up in the plan.

/** Spelling → canonical submission type. Only obvious duplicates; distinct types are never merged. */
export const SUBMISSION_TYPE_ALIASES: Record<string, string> = {
  'new submission': 'New submission',
  'qr code addition': 'QR code addition',
  'artwork update': 'Artwork update',
  'artworks update': 'Artwork update',
  'pil update': 'PIL update',
  'pil saftey update': 'PIL safety update',
  'pil safety update': 'PIL safety update',
  'dimensions update': 'Dimension change',
  'dimension change': 'Dimension change',
};

/** Spelling → canonical RA person. Combined values ("A / B") are kept as written. */
export const RA_PERSON_ALIASES: Record<string, string> = {
  // Real people's names are deliberately NOT listed here: this file ships in the public bundle.
  // Variants in a real workbook are derived at import time from the workbook itself
  // (deriveRaAliases, below), in the browser, so no names are stored in the code.

  // Fictional contacts used only by the synthetic sample workbook (fixtures/sample-plan.xlsx)
  'rana haddad': 'Rana Haddad',
  rana: 'Rana Haddad',
  tariq: 'Tariq Mansour',
  'tareq mansour': 'Tariq Mansour',
  'tariq mansour': 'Tariq Mansour',
  'leen k.': 'Leen Khoury',
  'leen khoury': 'Leen Khoury',
  'faris-odeh': 'Faris Odeh',
  'faris odeh': 'Faris Odeh',
  kareem: 'Kareem Nassar',
  'kareem nassar': 'Kareem Nassar',
  'maya s.': 'Maya Saleh',
};

/** Country spelling fixes (canonical casing comes from KNOWN_COUNTRIES). */
export const COUNTRY_ALIASES: Record<string, string> = {
  kuwit: 'Kuwait',
  ksa: 'Saudi Arabia',
  'u.a.e': 'UAE',
  'u.a.e.': 'UAE',
};

export const KNOWN_COUNTRIES = [
  'Algeria',
  'Bahrain',
  'Egypt',
  'Iraq',
  'Jordan',
  'Kuwait',
  'Lebanon',
  'Libya',
  'Morocco',
  'Oman',
  'Palestine',
  'Qatar',
  'Saudi Arabia',
  'Sudan',
  'Syria',
  'Tunisia',
  'UAE',
  'Yemen',
  'Kurdistan',
  'Ethiopia',
  'Kenya',
  'Nigeria',
  'Mauritania',
  'Somalia',
  'Djibouti',
  'GCC',
];

export const DIVISION_ALIASES: Record<string, string> = {
  'new submission -branded': 'New Submission-Branded',
  'new submission - branded': 'New Submission-Branded',
  'maintenance - branded': 'Maintenance-Branded',
  'ul - branded': 'UL-Branded',
};

/** Values that are ambiguous: sent to review with a suggestion instead of being auto-fixed. */
export const DIVISION_SUGGESTIONS: Record<string, string> = {
  branded: 'Maintenance-Branded',
  hsp: 'Maintenance-HSP',
};

export function aliasKey(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

const nameTokens = (s: string) => s.toLowerCase().split(/[\s\-_.]+/).filter(Boolean);
/** Loose key: case, hyphens, dots and single-letter middle initials ignored. */
function looseKey(s: string): string {
  const t = nameTokens(s);
  const long = t.filter((x, i) => x.length > 1 || i === 0);
  return (long.length >= 2 ? long : t).join(' ');
}

/**
 * Derive RA-person aliases from the names that appear in the workbook being imported:
 * - spellings that differ only in case, hyphens/dots or a middle initial collapse to the most
 *   frequent spelling ("omar-abuasba" → "Omar Abuasba");
 * - a first name alone maps to a full name only when exactly one full name starts with it
 *   ("Husam" → "Husam Barqawi"); "First L." likewise needs a unique match.
 * Combined values ("A / B") are kept as written. Anything not unique is left untouched.
 */
export function deriveRaAliases(values: string[]): Record<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const raw of values) {
    const v = raw.trim().replace(/\s+/g, ' ');
    if (!v || /[/&,+]/.test(v)) continue;
    const k = looseKey(v);
    const m = counts.get(k) ?? new Map<string, number>();
    m.set(v, (m.get(v) ?? 0) + 1);
    counts.set(k, m);
  }
  const titleScore = (s: string) => s.split(' ').filter((w) => /^[A-Z]/.test(w)).length;
  const canonical = new Map<string, string>();
  for (const [k, m] of counts) {
    const best = [...m.entries()].sort((a, b) => b[1] - a[1] || titleScore(b[0]) - titleScore(a[0]) || a[0].localeCompare(b[0]))[0][0];
    canonical.set(k, best);
  }
  const full = [...canonical.entries()].filter(([k]) => {
    const t = k.split(' ');
    return t.length >= 2 && t[t.length - 1].length > 1;
  });
  const out: Record<string, string> = {};
  for (const [k, m] of counts) {
    const toks = k.split(' ');
    let target = canonical.get(k)!;
    if (toks.length === 1) {
      const hits = full.filter(([fk]) => fk.split(' ')[0] === toks[0]);
      if (hits.length === 1) target = hits[0][1];
    } else if (toks.length === 2 && toks[1].length === 1) {
      const hits = full.filter(([fk]) => {
        const f = fk.split(' ');
        return f[0] === toks[0] && f[f.length - 1].startsWith(toks[1]);
      });
      if (hits.length === 1) target = hits[0][1];
    }
    for (const spelling of m.keys()) if (spelling !== target) out[aliasKey(spelling)] = target;
  }
  return out;
}
