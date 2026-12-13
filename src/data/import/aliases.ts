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
  // From the analysis of the real plan
  'bayan hanini': 'Bayan Hanini',
  yahya: 'Yahya Abuhameda',
  'yahya a.abuhameda': 'Yahya Abuhameda',
  'yahya abuhameda': 'Yahya Abuhameda',
  husam: 'Husam Barqawi',
  hussam: 'Husam Barqawi',
  'husam barqawi': 'Husam Barqawi',
  'omar-abuasba': 'Omar Abuasba',
  'omar abuasba': 'Omar Abuasba',
  samia: 'Samia Rabie',
  noor: 'Noor Qoujaq',
  suhaib: 'Suhaib Aldhaithim',
  'shatha r.': 'Shatha',
  'lana alattari': 'Lana Al-Attari',
  'lana al-attari': 'Lana Al-Attari',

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
