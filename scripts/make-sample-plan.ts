/**
 * Generates fixtures/sample-plan.xlsx — a SYNTHETIC labeling plan that mirrors the real workbook's
 * structure (same sheet name, exact headers incl. typos/trailing spaces) and plants every data quirk
 * the importer must handle. All product names and RA contacts are made up.
 *
 *   npm run sample
 *
 * Deterministic: the same seed always produces the same file.
 */
// xlsx-js-style (same API as SheetJS) so deliverable cells can carry fill colours.
import XLSX from 'xlsx-js-style';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLUMNS, PLAN_SHEET_NAME } from '../src/data/columns.ts';
import { addDays, isoToExcelSerial, minISO } from '../src/domain/dates.ts';

const AS_OF = '2026-12-13'; // the "today" the sample is built around
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures/sample-plan.xlsx');

// ---------- deterministic PRNG ----------
let seed = 20260713;
function rnd(): number {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
function weighted<T>(items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rnd() * total;
  for (const [v, w] of items) if ((r -= w) <= 0) return v;
  return items[items.length - 1][0];
}
function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- fictional vocabulary ----------
const PRE = ['Zen', 'Lumi', 'Vor', 'Cala', 'Dexo', 'Mira', 'Tor', 'Fena', 'Ralo', 'Quin', 'Selo', 'Paxi', 'Noro', 'Belu', 'Cori', 'Veno', 'Oxa', 'Tali', 'Ambi', 'Kelo', 'Siva', 'Ultra', 'Nexa', 'Pira'];
const SUF = ['trovax', 'drexin', 'mirol', 'lindex', 'zolam', 'fenor', 'tidra', 'procin', 'cortal', 'mabex', 'dinol', 'texa', 'silor', 'rexan', 'vastin', 'pramel', 'ludin', 'cefra'];
const FORMS = ['Tablets', 'Film-coated Tablets', 'Capsules', 'Oral Suspension', 'Solution for Injection', 'Powder for Injection', 'Cream', 'Syrup', 'Eye Drops', 'Pre-filled Syringe', 'Ointment', 'Sachets'];
const STRENGTHS = ['5 mg', '10 mg', '20 mg', '25 mg', '40 mg', '50 mg', '100 mg', '250 mg', '500 mg', '1 g', '2 mg/ml', '0.1%'];

const productPool: string[] = [];
while (productPool.length < 115) {
  const name = `${pick(PRE)}${pick(SUF)} ${pick(STRENGTHS)} ${pick(FORMS)}`;
  if (!productPool.includes(name)) productPool.push(name);
}

const COUNTRIES: [string, number][] = [
  ['Jordan', 14], ['Saudi Arabia', 14], ['Iraq', 10], ['Kuwait', 8], ['UAE', 8], ['Lebanon', 6], ['Egypt', 6],
  ['Algeria', 6], ['Oman', 4], ['Qatar', 4], ['Bahrain', 4], ['Yemen', 4], ['Libya', 3], ['Sudan', 3],
  ['Morocco', 3], ['Tunisia', 3], ['Palestine', 3],
];

const TYPES: [string, number][] = [
  ['Artwork update', 12], ['DL', 10], ['PIL safety update', 9], ['Renewal', 8], ['QR code addition', 6],
  ['New submission', 6], ['Variation - shelf life', 5], ['Manufacturer change', 5], ['Dimension change', 4],
  ['PIL update', 4], ['Name change', 3], ['Barcode update', 3], ['MAH transfer', 3], ['SmPC update', 4],
  ['Pack size addition', 3], ['Re-registration', 3], ['Unified artwork', 3], ['Strength addition', 2],
  ['Braille addition', 2], ['Storage condition update', 2], ['Site transfer', 2],
];

const RA_PEOPLE = ['Rana Haddad', 'Tariq Mansour', 'Leen Khoury', 'Faris Odeh', 'Kareem Nassar', 'Maya Saleh', 'Sara Daoud', 'Hadi Fakhoury', 'Nour Azar', 'Zaid Hamdan', 'Dima Shalabi', 'Yara Mikhael'];

// ---------- distribution (≈ real plan scaled to 300 rows) ----------
const ASSIGNEES: [string, number][] = [['Majd', 124], ['Eyad', 103], ['Ghaith', 44], ['Joseph', 25], ['Dania', 4]];
const STATUSES: [string, number][] = [
  ['Completed', 120], ['Not-Started', 51], ['In-Process', 49], ['Mock-up cycle', 46], ['Dropped', 13],
  ['Completed - Dropped', 10], ['Already Fulfilled', 6], ['On-hold', 5],
];
const expand = (pairs: [string, number][]) => shuffle(pairs.flatMap(([v, n]) => Array<string>(n).fill(v)));
const assigneeBag = expand(ASSIGNEES);
const statusBag = expand(STATUSES);
const N = assigneeBag.length; // 300

// ---------- row model ----------
type Cell = string | number | null | { date: string } | { text: string };
type MKey = 'cmc' | 'design' | 'mockup' | 'srSent' | 'srRec' | 'pvSent' | 'pvRec' | 'uploadReq' | 'uploaded';
interface Row {
  product: Cell;
  country: Cell;
  type: Cell;
  division: Cell;
  ra: Cell;
  assignee: Cell;
  month: Cell;
  priority: Cell;
  request?: Cell;
  deadline?: Cell;
  actual?: Cell;
  completion?: Cell;
  docs: Cell[]; // 7
  status: Cell;
  archived: Cell;
  braille: Cell;
  qr: Cell;
  m: Partial<Record<MKey, Cell>>;
  veeva: Cell;
  cmcMistakes: Cell;
  notes: Cell;
  comments: Cell;
  addsOn: Cell;
}

const D = (date: string) => ({ date });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthCell = (m: number) => `${m} (${MONTHS[m - 1]})`;

type Target = 'none' | 'cmc' | 'design' | 'mockup' | 'review' | 'reviewDone' | 'uploadReq' | 'complete';
const ORDER: Target[] = ['none', 'cmc', 'design', 'mockup', 'review', 'reviewDone', 'uploadReq', 'complete'];

/** Builds a monotonic milestone chain starting at `start`, up to `target`. */
function chain(start: string, target: Target, pvNA: boolean): Partial<Record<MKey, string>> {
  const out: Partial<Record<MKey, string>> = {};
  const reach = (t: Target) => ORDER.indexOf(target) >= ORDER.indexOf(t);
  if (!reach('cmc')) return out;
  let d = start;
  out.cmc = d;
  if (!reach('design')) return out;
  d = addDays(d, int(1, 5));
  out.design = d;
  if (!reach('mockup')) return out;
  d = addDays(d, int(3, 12));
  out.mockup = d;
  if (!reach('review')) return out;
  const sent = addDays(d, int(0, 3));
  out.srSent = sent;
  if (!pvNA) out.pvSent = addDays(sent, int(0, 1));
  if (!reach('reviewDone')) {
    // maybe one lane already back
    if (rnd() < 0.3) out.srRec = addDays(sent, int(2, 6));
    return out;
  }
  out.srRec = addDays(sent, int(2, 9));
  if (!pvNA) out.pvRec = addDays(out.pvSent!, int(2, 11));
  d = [out.srRec, out.pvRec].filter(Boolean).sort().pop()!;
  if (!reach('uploadReq')) return out;
  d = addDays(d, int(1, 3));
  out.uploadReq = d;
  if (!reach('complete')) return out;
  out.uploaded = addDays(d, int(1, 6));
  return out;
}

function lastOf(c: Partial<Record<MKey, string>>): string | undefined {
  return Object.values(c).filter(Boolean).sort().pop();
}

function shiftChain(c: Partial<Record<MKey, string>>, days: number) {
  for (const k of Object.keys(c) as MKey[]) c[k] = addDays(c[k]!, days);
}

const blankish = () => weighted<Cell>([[null, 55], [' ', 25], [' ', 12], ['  ', 8]]);

function baseRow(i: number): Row {
  const status = statusBag[i];
  const assignee = assigneeBag[i];
  const type = weighted(TYPES);
  const product = pick(productPool);
  const nCountries = weighted([[1, 82], [2, 12], [3, 4], [4, 2]]);
  const countries = new Set<string>();
  while (countries.size < nCountries) countries.add(weighted(COUNTRIES));
  const month = weighted([[7, 18], [8, 18], [9, 18], [10, 17], [11, 16], [12, 13]]);
  const division =
    type === 'New submission' ? 'New Submission-Branded' : weighted([['Maintenance-Branded', 70], ['UL-Branded', 18], ['UL - Biotech', 7], ['New Submission-Branded', 5]]);
  // Request date: within the month before or the month of the plan month
  let request = `2026-${String(month - 1).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`;
  if (rnd() < 0.5) request = addDays(request, int(10, 25));
  const pvNA = rnd() < 0.25;

  let target: Target;
  switch (status) {
    case 'Completed':
      target = 'complete';
      break;
    case 'Not-Started':
      target = rnd() < 0.7 ? 'none' : 'cmc';
      break;
    case 'In-Process':
    case 'Mock-up cycle':
      target = weighted<Target>([['cmc', 8], ['design', 18], ['mockup', 12], ['review', 30], ['reviewDone', 10], ['uploadReq', 14]]);
      break;
    case 'Dropped':
    case 'Completed - Dropped':
    case 'On-hold':
      target = weighted<Target>([['none', 3], ['cmc', 3], ['design', 3], ['mockup', 2], ['review', 2]]);
      break;
    default:
      target = rnd() < 0.5 ? 'none' : 'cmc';
  }

  const c = chain(addDays(request, int(0, 6)), target, pvNA);
  let req = request;
  // Keep every recorded date in the past (relative to AS_OF)
  const last = lastOf(c);
  const ceiling = status === 'Completed' ? addDays(AS_OF, -int(3, 40)) : addDays(AS_OF, -int(0, 25));
  if (last && last > ceiling) {
    const delta = -(Math.round((Date.parse(last) - Date.parse(ceiling)) / 86400000));
    shiftChain(c, delta);
    req = addDays(req, delta);
  }
  if (req > AS_OF) req = addDays(AS_OF, -int(1, 10));
  const firstDate = minISO(...Object.values(c));
  if (firstDate && req > firstDate) req = addDays(firstDate, -int(0, 4));

  // Deadline: completed ones well after request; active ones spread around AS_OF
  let deadline: string;
  if (status === 'Completed' || status.startsWith('Completed') || status === 'Dropped' || status === 'Already Fulfilled')
    deadline = addDays(req, int(20, 45));
  else
    deadline = addDays(AS_OF, weighted<number>([[int(-40, -1), 30], [int(0, 7), 22], [int(8, 45), 48]]));

  const docs: Cell[] = [
    weighted<Cell>([[1, 50], [2, 30], [null, 15], [3, 5]]), // SPC
    weighted<Cell>([[1, 60], [2, 15], [null, 25]]), // PIL
    weighted<Cell>([[1, 55], [null, 40], [2, 5]]), // aPIL
    weighted<Cell>([[1, 35], [null, 65]]), // Designed PIL
    weighted<Cell>([[1, 40], [2, 30], [3, 10], [4, 5], [null, 15]]), // Box/label
    rnd() < 0.15 ? 1 : blankish(), // JL — NBSP / whitespace quirks
    rnd() < 0.1 ? 1 : blankish(), // TF
  ];

  const row: Row = {
    product,
    country: [...countries].join(', '),
    type,
    division,
    ra: pick(RA_PEOPLE),
    assignee,
    month: monthCell(month),
    priority: weighted<Cell>([[null, 85], ['A', 5], ['B', 4], ['C', 3], [1, 3]]),
    request: D(req),
    deadline: D(deadline),
    actual: rnd() < 0.55 ? D(addDays(deadline, int(-5, 10))) : null,
    completion: c.uploaded ? D(c.uploaded) : null,
    docs,
    status,
    archived: status === 'Completed' && rnd() < 0.35 ? 'Yes' : null,
    braille: weighted<Cell>([['Yes', 25], ['No', 45], ['NA', 15], [null, 15]]),
    qr: type === 'QR code addition' ? 'Yes' : weighted<Cell>([['Yes', 30], ['No', 40], ['NA', 15], [null, 15]]),
    m: {},
    veeva: null,
    cmcMistakes: null,
    notes: weighted<Cell>([[null, 75], ['Awaiting final composition from RA', 5], ['Unified artwork with GCC pack', 4], ['Check barcode with supply chain', 4], ['Second mockup round requested by SR', 4], ['Arabic text to be verified by RA', 4], ['Urgent — tender', 4]]),
    comments: null,
    addsOn: weighted<Cell>([[null, 85], ['DL', 7], ['QR code', 4], ['Braille', 4]]),
  };
  for (const [k, v] of Object.entries(c) as [MKey, string][]) row.m[k] = D(v);
  if (pvNA) {
    row.m.pvSent = 'NA';
    row.m.pvRec = 'NA';
    if (target === 'none' || target === 'cmc' || target === 'design' || target === 'mockup') {
      if (rnd() < 0.5) {
        delete row.m.pvSent;
        delete row.m.pvRec;
      }
    }
  }
  if (status === 'Not-Started' && rnd() < 0.1) row.deadline = D(addDays(AS_OF, int(10, 40)));
  return row;
}

const rows: Row[] = Array.from({ length: N }, (_, i) => baseRow(i));

// ---------- plant every quirk ----------
let cursor = 3;
const findRow = (pred: (r: Row, i: number) => boolean): Row => {
  for (let k = 0; k < rows.length; k++) {
    const i = (cursor + k * 7) % rows.length;
    if (pred(rows[i], i) && !(rows[i] as Row & { _used?: boolean })._used) {
      (rows[i] as Row & { _used?: boolean })._used = true;
      cursor = (i + 11) % rows.length;
      return rows[i];
    }
  }
  throw new Error('no row matches');
};
const isCompleted = (r: Row) => r.status === 'Completed';
const isActive = (r: Row) => r.status === 'In-Process' || r.status === 'Mock-up cycle';

// Trailing / double spaces
for (let k = 0; k < 6; k++) findRow((r) => r.country === 'Yemen').country = 'Yemen ';
for (let k = 0; k < 6; k++) findRow((r) => r.country === 'UAE').country = 'UAE ';
for (let k = 0; k < 4; k++) {
  const r = findRow(() => true);
  r.product = String(r.product).replace(' ', '  ');
}
for (let k = 0; k < 5; k++) {
  const r = findRow(() => true);
  r.ra = `${r.ra} `;
}
// Country spellings and multi-country cells
findRow((r) => String(r.country).startsWith('Kuwait')).country = 'Kuwit';
findRow((r) => String(r.country).startsWith('Kuwait')).country = 'kuwait';
findRow(() => true).country = 'Kuwait, Bahrain';
findRow(() => true).country = 'Kuwait,Oman,Qatar, Bahrain';
findRow(() => true).country = 'Iraq , Lebanon';

// Submission type variants
const typeVariants: [string, string, number][] = [
  ['New submission', 'New Submission', 30],
  ['QR code addition', 'QR Code addition', 20],
  ['Artwork update', 'Artwork Update', 3],
  ['Artwork update', 'Artworks update', 2],
  ['Artwork update', 'Artworks Update', 2],
  ['PIL update', 'PIL Update', 3],
  ['PIL safety update', 'PIL Saftey update', 2],
  ['Dimension change', 'Dimensions update', 2],
];
for (const [canon, variant, n] of typeVariants) {
  for (let k = 0; k < n; k++) {
    try {
      findRow((r) => r.type === canon).type = variant;
    } catch {
      const r = findRow(() => true);
      r.type = variant;
      if (canon === 'New submission') r.division = 'New Submission-Branded';
    }
  }
}
// RA division quirks
for (let k = 0; k < 4; k++) findRow((r) => r.division === 'New Submission-Branded').division = 'New Submission -Branded';
for (let k = 0; k < 2; k++) findRow((r) => r.division === 'Maintenance-Branded').division = 'Branded';
// Status spelling
findRow((r) => r.status === 'In-Process').status = 'In process';
// RA person aliases (fictional people)
const raVariants: [string, string][] = [
  ['Rana Haddad', 'rana haddad'], ['Rana Haddad', 'Rana'], ['Tariq Mansour', 'Tariq'], ['Tariq Mansour', 'Tareq Mansour'],
  ['Leen Khoury', 'Leen K.'], ['Faris Odeh', 'Faris-Odeh'], ['Faris Odeh', 'faris odeh'], ['Kareem Nassar', 'Kareem'],
  ['Maya Saleh', 'Maya S.'],
];
for (const [, v] of raVariants) for (let k = 0; k < 2; k++) findRow(() => true).ra = v;
findRow(() => true).ra = 'Leen Khoury / Faris Odeh';

// Tags: DL in CMC (×12), Unified in design columns (×12, mixed case), On hold (×1, lowercase)
for (let k = 0; k < 12; k++) findRow((r) => r.m.cmc !== undefined && r.m.design !== undefined).m.cmc = 'DL';
const unifiedSpellings = ['Unified', 'unified', 'Unified', 'UNIFIED', 'unified', 'Unified'];
for (let k = 0; k < 12; k++) {
  const r = findRow((x) => x.m.mockup !== undefined);
  if (k % 2 === 0) r.m.design = unifiedSpellings[k % 6];
  else r.m.mockup = unifiedSpellings[k % 6];
}
{
  const r = findRow((x) => x.status === 'On-hold');
  if (r.m.design !== undefined && r.m.mockup === undefined) r.m.mockup = 'on hold';
  else if (r.m.cmc !== undefined) r.m = { cmc: r.m.cmc, design: 'on hold' };
  else r.m = { cmc: 'on hold' };
}

// Crafted rows: explicit dates so the planted problems are exact.
function crafted(r: Row, m: Partial<Record<MKey, Cell>>, extra: Partial<Row> = {}) {
  r.m = m;
  Object.assign(r, extra);
}

// Dates typed as text (day/month without year → plan year)
['13/7', '14/7', '15/7', '16/7'].forEach((txt, k) => {
  const day = 13 + k;
  const r = findRow(isCompleted);
  const cmc = `2026-07-${day}`;
  crafted(
    r,
    {
      cmc: { text: txt },
      design: D(addDays(cmc, 2)),
      mockup: D(addDays(cmc, 9)),
      srSent: D(addDays(cmc, 10)),
      srRec: D(addDays(cmc, 15)),
      pvSent: 'NA',
      pvRec: 'NA',
      uploadReq: D(addDays(cmc, 17)),
      uploaded: D(addDays(cmc, 20)),
    },
    { request: D('2026-07-08'), deadline: D('2026-08-15'), completion: D(addDays(cmc, 20)), month: monthCell(7) },
  );
});
crafted(
  findRow(isCompleted),
  {
    cmc: D('2026-08-03'), design: D('2026-08-05'), mockup: D('2026-08-14'), srSent: { text: '19/08/2026' },
    srRec: D('2026-08-25'), pvSent: D('2026-08-19'), pvRec: D('2026-08-27'), uploadReq: D('2026-08-30'), uploaded: D('2026-09-02'),
  },
  { request: D('2026-08-01'), deadline: D('2026-09-10'), completion: D('2026-09-02'), month: monthCell(8) },
);
findRow((r) => isActive(r)).deadline = { text: '26.10.2026' };
findRow((r) => r.actual != null).actual = { text: '29-Oct-2026' };

// Invalid date: 31-Sep-2026 in Completion date
crafted(
  findRow(isCompleted),
  {
    cmc: D('2026-09-01'), design: D('2026-09-03'), mockup: D('2026-09-12'), srSent: D('2026-09-14'), srRec: D('2026-09-20'),
    pvSent: 'NA', pvRec: 'NA', uploadReq: D('2026-09-24'), uploaded: D('2026-09-30'),
  },
  { request: D('2026-08-28'), deadline: D('2026-10-05'), completion: { text: '31-Sep-2026' }, month: monthCell(9) },
);

// Day/month swaps (stored as real dates with day and month swapped)
// S1: design request stored 7 Dec 2026, real 12 Jul (following steps in July)
crafted(
  findRow(isCompleted),
  {
    cmc: D('2026-07-05'), design: D('2026-12-07'), mockup: D('2026-07-20'), srSent: D('2026-07-22'), srRec: D('2026-07-28'),
    pvSent: D('2026-07-22'), pvRec: D('2026-07-30'), uploadReq: D('2026-08-02'), uploaded: D('2026-08-05'),
  },
  { request: D('2026-07-01'), deadline: D('2026-08-10'), completion: D('2026-08-05'), month: monthCell(7) },
);
// S2: CMC stored 5 Oct 2026, real 10 May
crafted(
  findRow(isCompleted),
  {
    cmc: D('2026-10-05'), design: D('2026-05-12'), mockup: D('2026-05-25'), srSent: D('2026-06-01'), srRec: D('2026-06-08'),
    pvSent: 'NA', pvRec: 'NA', uploadReq: D('2026-06-10'), uploaded: D('2026-06-15'),
  },
  { request: D('2026-05-06'), deadline: D('2026-06-30'), completion: D('2026-06-15'), month: monthCell(7) },
);
// S3: SR and PV sent stored 10 Dec 2026, real 12 Oct (awaiting upload)
crafted(
  findRow(isActive),
  {
    cmc: D('2026-09-20'), design: D('2026-09-28'), mockup: D('2026-10-08'), srSent: D('2026-12-10'), srRec: D('2026-10-20'),
    pvSent: D('2026-12-10'), pvRec: D('2026-10-22'), uploadReq: D('2026-10-25'),
  },
  { request: D('2026-09-15'), deadline: D('2026-11-15'), completion: null, month: monthCell(10) },
);
// S4: CMC stored 11 May 2026, real 5 Nov — more than 150 days before the request date
crafted(
  findRow(isActive),
  { cmc: D('2026-05-11'), design: D('2026-11-09'), mockup: D('2026-11-20') },
  { request: D('2026-11-03'), deadline: D('2026-12-20'), completion: null, month: monthCell(11) },
);
// S5: uploaded stored 8 Nov 2026, real 11 Aug
crafted(
  findRow(isCompleted),
  {
    cmc: D('2026-07-20'), design: D('2026-07-22'), mockup: D('2026-07-30'), srSent: D('2026-08-01'), srRec: D('2026-08-06'),
    pvSent: D('2026-08-01'), pvRec: D('2026-08-07'), uploadReq: D('2026-08-09'), uploaded: D('2026-11-08'),
  },
  { request: D('2026-07-15'), deadline: D('2026-08-20'), completion: D('2026-08-11'), month: monthCell(8) },
);
// S6: mockup received 25 Oct after everything else (cannot be a swap) → "Please check"
crafted(
  findRow(isCompleted),
  {
    cmc: D('2026-09-15'), design: D('2026-09-20'), mockup: D('2026-10-25'), srSent: D('2026-09-30'), srRec: D('2026-10-05'),
    pvSent: 'NA', pvRec: 'NA', uploadReq: D('2026-10-07'), uploaded: D('2026-10-09'),
  },
  { request: D('2026-09-10'), deadline: D('2026-10-20'), completion: D('2026-10-09'), month: monthCell(9) },
);
// S7: PV response dated in the future → "Please check"
crafted(
  findRow(isActive),
  { cmc: D('2026-10-28'), design: D('2026-11-02'), mockup: D('2026-11-12'), srSent: D('2026-11-15'), pvSent: D('2026-11-15'), pvRec: D('2026-12-28') },
  { request: D('2026-10-25'), deadline: D('2026-12-05'), completion: null, month: monthCell(11) },
);

// Unknown assignee, missing deadlines, values that can't be parsed
findRow(isActive).assignee = 'Rami';
for (let k = 0; k < 2; k++) findRow(isActive).deadline = null;
findRow((r) => isActive(r) && r.m.srSent !== undefined && r.m.srRec === undefined).m.srRec = 'sent by email';
findRow(() => true).docs[4] = '2 (EN+AR)';
for (let k = 0; k < 3; k++) findRow((r) => typeof r.docs[1] === 'number').docs[1] = String(1);
// One February task (as in the real plan)
findRow((r) => r.status === 'Completed' && String(r.month).startsWith('7')).month = monthCell(2);
// Comments in the team's style
const commentRows = [
  '11.06.2026: An email should be sent to the RA contact regarding the submission date',
  '03.09.2026: Waiting for the updated composition sheet',
  '21.10.2026: Mockup returned with comments on the Arabic leaflet',
  '02.11.2026: Submission postponed to Q1 2027',
];
for (const c of commentRows) findRow(() => true).comments = c;

// ---------- write the workbook ----------
function toCell(v: Cell | undefined): XLSX.CellObject | undefined {
  if (v == null) return undefined;
  if (typeof v === 'number') return { t: 'n', v };
  if (typeof v === 'string') return { t: 's', v };
  if ('date' in v) return { t: 'n', v: isoToExcelSerial(v.date), z: 'dd/mm/yyyy' };
  return { t: 's', v: v.text };
}

const ws: XLSX.WorkSheet = {};
COLUMNS.forEach((c, ci) => (ws[XLSX.utils.encode_cell({ r: 0, c: ci })] = { t: 's', v: c.header }));
const all: Row[] = [...rows];
// Two stray rows without a product name (must be reported as skipped, not silently dropped)
const stray = (note: string): Row => ({
  ...baseRow(0), product: null, country: null, type: null, ra: null, assignee: null, month: null, status: null,
  request: null, deadline: null, actual: null, completion: null, docs: [null, null, null, null, null, null, null],
  m: {}, notes: note, comments: null, addsOn: null, braille: null, qr: null, archived: null, priority: null, division: null,
});
all.splice(150, 0, stray('Placeholder — product to be confirmed'));
all.push(stray('Row kept for next half-year'));

all.forEach((r, ri) => {
  const vals: (Cell | undefined)[] = [
    null, r.product, r.country, r.type, r.division, r.ra, r.assignee, r.month, r.priority, r.request, r.deadline,
    r.actual, r.completion, ...r.docs, r.status, r.archived, r.braille, r.qr,
    r.m.cmc, r.m.design, r.m.mockup, r.m.srSent, r.m.srRec, r.m.pvSent, r.m.pvRec, r.m.uploadReq, r.m.uploaded,
    r.veeva, r.cmcMistakes, r.notes, r.comments, r.addsOn,
  ];
  vals.forEach((v, ci) => {
    const cell = toCell(v);
    if (cell) ws[XLSX.utils.encode_cell({ r: ri + 1, c: ci })] = cell;
  });
});
// Deliverable cell colours (columns N–T), as the team marks them in the workbook:
// purple = in process, yellow = mock-up cycle, pink = with SR/PV, green = completed.
// Deterministic (row index based) so the random data above is unchanged. One unrecognised colour
// (dark red) and one close shade (light purple) exercise the import report.
const DOC_COL0 = COLUMNS.findIndex((c) => c.field === 'docs.spc');
const FILL = { purple: '7030A0', yellow: 'FFFF00', pink: 'FA43CF', green: '92D050' };
let unknownPlaced = false;
let approxPlaced = false;
all.forEach((r, ri) => {
  if (!r.product) return;
  const active = isActive(r);
  const done = r.status === 'Completed';
  if (!active && !(done && ri % 2 === 0)) return;
  r.docs.forEach((v, k) => {
    if (typeof v !== 'number' || v <= 0) return;
    let rgb: string | undefined;
    if (done) rgb = FILL.green;
    else if (r.m.srSent || r.m.pvSent) rgb = (ri + k) % 3 === 0 ? FILL.green : FILL.pink;
    else if (r.m.mockup || r.m.design) rgb = (ri + k) % 2 === 0 ? FILL.yellow : FILL.purple;
    else if (r.m.cmc) rgb = (ri + k) % 3 === 0 ? undefined : FILL.purple;
    if (!rgb) return;
    if (!unknownPlaced && r.m.cmc && k === 0) {
      rgb = 'C00000';
      unknownPlaced = true;
    } else if (!approxPlaced && rgb === FILL.purple && k === 1) {
      rgb = 'B4A7D6';
      approxPlaced = true;
    }
    const addr = XLSX.utils.encode_cell({ r: ri + 1, c: DOC_COL0 + k });
    const cell = ws[addr] as XLSX.CellObject & { s?: unknown };
    if (cell) cell.s = { fill: { patternType: 'solid', fgColor: { rgb } } };
  });
});

ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: all.length, c: COLUMNS.length - 1 } });
ws['!cols'] = COLUMNS.map((c) => ({ wch: Math.min(Math.max(c.header.length, 10), 28) }));

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Status'], ['Not-Started'], ['In-Process'], ['Completed']]), 'List');
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Colour'], ['Completed'], ['Pending feedback']]), 'Color code');
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['(first half-year plan, synthetic)']]), 'Plan of 2026-H1');
XLSX.utils.book_append_sheet(wb, ws, PLAN_SHEET_NAME);
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([COLUMNS.map((c) => c.header)]), 'HSP - Plan of 2026-H2');
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Deliverables'], [0]]), 'Calcuator');

mkdirSync(dirname(OUT), { recursive: true });
const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
writeFileSync(OUT, buf);

const count = (k: (r: Row) => string) => all.filter((r) => r.product).reduce<Record<string, number>>((a, r) => ((a[k(r)] = (a[k(r)] ?? 0) + 1), a), {});
console.log(`Wrote ${OUT}`);
console.log(`Task rows: ${all.filter((r) => r.product).length} (+${all.filter((r) => !r.product).length} rows without product name)`);
console.log('By assignee:', count((r) => String(r.assignee)));
console.log('By status:', count((r) => String(r.status)));
