// Stable task identifiers: a 53-bit hash (cyrb53) of the original Excel row number plus
// product, countries and submission type. Exported in column AM so re-imports match reliably.

export function hashString(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(36).padStart(11, '0');
}

export function makeAppId(row: number | undefined, productName: string, countries: string[], submissionType: string): string {
  const key = [row ?? 'new', productName.trim().toLowerCase(), countries.join('|').toLowerCase(), submissionType.toLowerCase()].join('§');
  return 't' + hashString(key);
}

export function randomId(prefix = 'id'): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return prefix + '_' + hashString(rnd + Date.now());
}
