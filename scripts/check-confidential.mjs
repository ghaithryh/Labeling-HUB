// Guard against committing confidential material. Runs in CI on every push / PR.
// Fails on: spreadsheets other than the synthetic fixture, credentials or tokens, private
// SharePoint/OneDrive links, and tenant-specific identifiers.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
const problems = [];

const ALLOWED_SHEETS = new Set(['fixtures/sample-plan.xlsx']);
for (const f of files) if (/\.(xlsx|xlsm|xls|csv)$/i.test(f) && !ALLOWED_SHEETS.has(f)) problems.push(`${f}: spreadsheet files must not be committed`);

const PATTERNS = [
  [/client_secret\s*[:=]\s*['"][^'"<]{8,}/i, 'client secret'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JWT / access token'],
  [/https:\/\/[a-z0-9-]+(-my)?\.sharepoint\.com\/[^\s'"<>)]+/i, 'SharePoint link'],
  [/https:\/\/1drv\.ms\/[^\s'"<>)]+/i, 'OneDrive link'],
  [/https:\/\/forms\.(office|microsoft)\.com\/[^\s'"<>)]*\?id=[A-Za-z0-9_-]{10,}/i, 'Microsoft Forms link'],
  [/AccountKey=[A-Za-z0-9+/=]{20,}/, 'storage account key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
];
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|html|css|yml|yaml|txt|svg)$/i;
for (const f of files) {
  if (!TEXT.test(f) || f.endsWith('package-lock.json') || f.startsWith('dist-single/')) continue;
  const s = readFileSync(f, 'utf8');
  for (const [re, what] of PATTERNS) if (re.test(s)) problems.push(`${f}: looks like a ${what}`);
}
if (problems.length) {
  console.error('Confidential-material check failed:\n' + problems.map((p) => '  - ' + p).join('\n'));
  process.exit(1);
}
console.log(`Confidential-material check passed (${files.length} files).`);
