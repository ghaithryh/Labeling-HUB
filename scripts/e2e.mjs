// End-to-end acceptance checks in a real browser (Playwright Chromium).
// Usage: npm run build && npx vite preview --port 4173 &  then  node scripts/e2e.mjs [baseUrl]
// Checks: one-tap "Today" updates KPIs + history instantly, Ctrl/Cmd+Z undo, permissions (view only),
// per-user saved views, Excel export → re-import is identical, my-updates export → supervisor merge,
// and that the app makes no network request outside its own origin.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const origin = new URL(BASE).origin;
const tmp = mkdtempSync(join(tmpdir(), 'lh-e2e-'));
const results = [];
const external = [];
const errors = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function watch(page) {
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
}

async function state(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('labeling-hub');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction('state', 'readonly');
          const g = tx.objectStore('state').get('labeling-hub-v1');
          g.onsuccess = () => resolve(JSON.parse(g.result).state);
          g.onerror = () => reject(g.error);
        };
      }),
  );
}

async function start(browser, user, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE);
  await page.getByRole('button', { name: new RegExp(user) }).first().click();
  await page.getByRole('button', { name: /Try with sample data/ }).first().click();
  await page.getByText(/Imported 300 tasks/).first().waitFor({ timeout: 15000 });
  const skip = page.getByRole('button', { name: 'Skip tour' });
  await skip.waitFor({ timeout: 4000 }).catch(() => {});
  if (await skip.count()) await skip.click();
  return { ctx, page };
}

async function switchUser(page, name) {
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Search products/).fill(`switch ${name}`);
  await page.keyboard.press('Enter');
  // First time on this device, the guided tour opens for the new user: skip it.
  await page.getByRole('button', { name: 'Skip tour' }).click({ timeout: 3000 }).catch(() => {});
}

async function kpi(page, label) {
  const card = page.locator('[data-tour="kpis"] button', { hasText: label }).first();
  return Number((await card.locator('.tnum').first().textContent()).trim());
}

const browser = await chromium.launch();
try {
  // ---------- Member: Majd ----------
  const { ctx, page } = await start(browser, 'Majd');
  await page.goto(BASE + '#my-day');
  const needs = page.locator('[data-tour="needs-action"]');
  await needs.waitFor();
  const before = await state(page);
  const activeBefore = await kpi(page, 'Active');
  const waitingBefore = await kpi(page, 'Waiting on others');
  const btn = needs.getByRole('button', { name: /Mockup request sent — today|Sent to SR & PV — today/ }).first();
  const label = await btn.textContent();
  await btn.click();
  await page.waitForTimeout(400);
  const waitingAfter = await kpi(page, 'Waiting on others');
  check('One-tap "Today" moves the task to waiting-on-others instantly', waitingAfter === waitingBefore + 1, `${label.trim()}: waiting ${waitingBefore} → ${waitingAfter}`);
  const after = await state(page);
  const changed = Object.values(after.tasks).filter((t) => t.history.length > (before.tasks[t.appId]?.history.length ?? 0));
  check('Activity history records who/when/field/old/new', changed.length === 1 && changed[0].history.at(-1).by === 'Majd' && 'from' in changed[0].history.at(-1), changed[0]?.history.at(-1)?.field);
  check('Active count unchanged by a milestone', (await kpi(page, 'Active')) === activeBefore);

  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  check('Ctrl+Z undoes the change', (await kpi(page, 'Waiting on others')) === waitingBefore);

  // Permissions: open one of Eyad's tasks.
  const eyadTask = Object.values(after.tasks).find((t) => t.assignee === 'Eyad');
  await page.goto(BASE + `#team/task-${eyadTask.appId}`);
  await page.getByText('View only — assigned to Eyad').first().waitFor({ timeout: 5000 }).then(
    () => check('Members see other people’s tasks as view only', true),
    () => check('Members see other people’s tasks as view only', false),
  );
  const todayButtons = page.locator('[aria-label="Product page"] button', { hasText: /^Today$/ });
  const enabled = await todayButtons.evaluateAll((els) => els.filter((e) => !e.disabled).length);
  check('Milestone buttons are disabled on a view-only task', enabled === 0, `${enabled} enabled`);

  // Per-user saved views: Majd picks "Overdue", Eyad keeps his own default.
  await page.goto(BASE + '#tasks');
  await page.getByRole('tab', { name: /Overdue/ }).click();
  await switchUser(page, 'eyad');
  await page.goto(BASE + '#tasks');
  const eyadSel = await page.getByRole('tab', { selected: true }).textContent();
  await switchUser(page, 'majd');
  await page.goto(BASE + '#tasks');
  const majdSel = await page.getByRole('tab', { selected: true }).textContent();
  check('Filters and saved views are kept per user', /Overdue/.test(majdSel) && /All active/.test(eyadSel), `Majd: ${majdSel.replace(/\d+/, '').trim()}, Eyad: ${eyadSel.replace(/\d+/, '').trim()}`);

  // Excel round trip: export, then re-import the exported file.
  await page.goto(BASE + '#data');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export full plan/ }).click();
  const xlsxPath = join(tmp, 'plan.xlsx');
  await (await dl).saveAs(xlsxPath);
  const s1 = await state(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Import plan/ }).click();
  await (await chooser).setFiles(xlsxPath);
  await page.waitForTimeout(2500);
  const s2 = await state(page);
  const strip = (t) => JSON.stringify({ ...t, history: undefined, updatedAt: undefined, updatedBy: undefined, sourceRow: undefined, createdAt: undefined });
  const diffs = Object.keys(s1.tasks).filter((id) => !s2.tasks[id] || strip(s1.tasks[id]) !== strip(s2.tasks[id]));
  check('Export → re-import keeps every task identical', diffs.length === 0 && Object.keys(s2.tasks).length === Object.keys(s1.tasks).length, `${Object.keys(s2.tasks).length} tasks, ${diffs.length} differ`);

  // My updates: record a step, export the updates file.
  await page.goto(BASE + '#my-day');
  const step = page.locator('[data-tour="needs-action"]').getByRole('button', { name: /— today/ }).first();
  const stepLabel = (await step.textContent()).trim();
  await step.click();
  await page.waitForTimeout(300);
  const mine = await state(page);
  const touched = Object.values(mine.tasks).find((t) => t.history.at(-1)?.by === 'Majd' && t.history.at(-1).at > s2.meta.importedAt);
  await page.goto(BASE + '#data');
  const dl2 = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export my updates/ }).click();
  const updPath = join(tmp, 'majd-updates.json');
  await (await dl2).saveAs(updPath);
  check('Member can export “my updates”', !!touched, stepLabel);
  await ctx.close();

  // ---------- Supervisor on another device ----------
  const sup = await start(browser, 'Jomana');
  await sup.page.goto(BASE + '#data');
  const ch = sup.page.waitForEvent('filechooser');
  await sup.page.getByRole('button', { name: /Merge team updates/ }).click();
  await (await ch).setFiles(updPath);
  const dialog = sup.page.getByRole('dialog', { name: /Merge updates/ });
  await dialog.waitFor();
  const desc = await dialog.locator('p').first().textContent();
  await dialog.getByRole('button', { name: /^Apply \d+ change/ }).click();
  await sup.page.waitForTimeout(400);
  const merged = await state(sup.page);
  const t = merged.tasks[touched.appId];
  const lastField = touched.history.at(-1).field;
  const got = lastField.startsWith('m.') ? t.m[lastField.slice(2)] : t[lastField];
  check('Supervisor merges the updates file (diff preview → apply)', JSON.stringify(got) === JSON.stringify(touched.history.at(-1).to), desc.trim());
  check('Merged change keeps the original author', t.history.some((h) => h.by === 'Majd'));
  await sup.ctx.close();
} catch (e) {
  check('E2E run finished without exceptions', false, e.message.split('\n').slice(0, 3).join(' ') + ' @ ' + (e.stack.split('\n').find((l) => l.includes('e2e.mjs')) ?? ''));
} finally {
  await browser.close();
}

check('No network requests outside the app’s own origin', external.length === 0, external.slice(0, 3).join(', '));
check('No runtime errors in the console', errors.length === 0, errors.slice(0, 2).join(' | '));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
