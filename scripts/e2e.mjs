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
let lastPage = null;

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
  lastPage = page;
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
  // Wait for the filtered option instead of pressing Enter straight away (cmdk filters async).
  await page.getByRole('option', { name: new RegExp(`Switch to ${name}`, 'i') }).click();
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
  check('Filters and saved views are kept per user', /Overdue/.test(majdSel) && /All open/.test(eyadSel), `Majd: ${majdSel.replace(/\d+/, '').trim()}, Eyad: ${eyadSel.replace(/\d+/, '').trim()}`);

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
  // Cell references (dl.*.cell) are provenance of the file read; like sourceRow they shift when stray rows are dropped.
  const strip = (t) =>
    JSON.stringify({
      ...t,
      dl: t.dl && Object.fromEntries(Object.entries(t.dl).map(([k, d]) => [k, { ...d, cell: undefined }])),
      history: undefined,
      updatedAt: undefined,
      updatedBy: undefined,
      sourceRow: undefined,
      createdAt: undefined,
    });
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

  // ---------- Guided tour: anchored spotlight, scroll lock, placement (desktop / tablet / phone) ----------
  for (const [name, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['tablet', { width: 820, height: 1180 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const c = await browser.newContext({ viewport, hasTouch: name === 'phone', isMobile: name === 'phone' });
    const p = await c.newPage();
    watch(p);
    await p.goto(BASE);
    await p.getByRole('button', { name: /Ghaith/ }).first().click();
    await p.getByRole('button', { name: /Try with sample data/ }).first().click();
    await p.getByTestId('tour-card').waitFor({ timeout: 8000 });
    let aligned = true;
    let overlapFree = true;
    let locked = true;
    let wheelBlocked = true;
    const notes = [];
    const steps = Number((await p.getByTestId('tour-card').textContent()).match(/of (\d+)/)[1]);
    for (let k = 0; k < steps; k++) {
      await p.waitForTimeout(900);
      const g = await p.evaluate(() => {
        const card = document.querySelector('[data-testid="tour-card"]').getBoundingClientRect();
        const spotEl = document.querySelector('[data-testid="tour-spotlight"]');
        const spot = spotEl?.getBoundingClientRect();
        const want = document.querySelector('[data-testid="tour-card"]').dataset.target;
        const target = want
          ? [...document.querySelectorAll(`[data-tour="${want}"]`)].find((e) => {
              const r = e.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            })
          : null;
        const t = target?.getBoundingClientRect();
        const main = document.getElementById('main');
        return {
          placement: document.querySelector('[data-testid="tour-card"]').dataset.placement,
          card: { l: card.left, t: card.top, r: card.right, b: card.bottom },
          spot: spot && { l: spot.left, t: spot.top, r: spot.right, b: spot.bottom },
          target: t && { l: t.left, t: t.top, r: t.right, b: t.bottom },
          vw: innerWidth,
          vh: innerHeight,
          lock: document.documentElement.classList.contains('tour-lock') && getComputedStyle(main).overflowY === 'hidden',
          scrollTop: main.scrollTop,
        };
      });
      if (!g.lock) locked = false;
      if (g.spot && g.target) {
        // spotlight = target (+8px padding), clamped to the viewport
        const exp = { l: Math.max(4, g.target.l - 8), t: Math.max(4, g.target.t - 8), r: Math.min(g.vw - 4, g.target.r + 8), b: Math.min(g.vh - 4, g.target.b + 8) };
        const off = Math.max(...['l', 't', 'r', 'b'].map((k2) => Math.abs(exp[k2] - g.spot[k2])));
        if (off > 2) {
          aligned = false;
          notes.push(`step ${k + 1} off by ${off.toFixed(1)}px`);
        }
        const inter = g.card.l < g.spot.r && g.card.r > g.spot.l && g.card.t < g.spot.b && g.card.b > g.spot.t;
        if (inter && !g.placement.startsWith('overlay')) {
          overlapFree = false;
          notes.push(`step ${k + 1} card overlaps (${g.placement})`);
        }
      }
      if (g.card.l < 0 || g.card.t < 0 || g.card.r > g.vw + 0.5 || g.card.b > g.vh + 0.5) {
        overlapFree = false;
        notes.push(`step ${k + 1} card off-screen`);
      }
      // the page must not scroll under the tour
      await p.mouse.move(g.vw / 2, g.vh - 40);
      await p.mouse.wheel(0, 600);
      await p.waitForTimeout(150);
      const st = await p.evaluate(() => document.getElementById('main').scrollTop);
      if (Math.abs(st - g.scrollTop) > 1) wheelBlocked = false;
      if (name === 'desktop' && k === 0) {
        // resize mid-tour: spotlight must follow
        await p.setViewportSize({ width: 1180, height: 820 });
        await p.waitForTimeout(400);
        const again = await p.evaluate(() => {
          const s2 = document.querySelector('[data-testid="tour-spotlight"]').getBoundingClientRect();
          const t2 = document.querySelector('[data-tour="kpis"]').getBoundingClientRect();
          return Math.abs(s2.left - (t2.left - 8)) + Math.abs(s2.top - Math.max(4, t2.top - 8));
        });
        if (again > 3) {
          aligned = false;
          notes.push(`after resize off by ${again.toFixed(1)}px`);
        }
        await p.setViewportSize(viewport);
        await p.waitForTimeout(300);
      }
      const next = p.getByTestId('tour-card').getByRole('button', { name: k === steps - 1 ? 'Get started' : 'Next' });
      await next.click();
    }
    await p.waitForTimeout(300);
    const restored = await p.evaluate(() => !document.documentElement.classList.contains('tour-lock') && getComputedStyle(document.getElementById('main')).overflowY !== 'hidden');
    check(`Tour (${name}): spotlight anchored to each target, follows resize`, aligned, notes.join('; '));
    check(`Tour (${name}): tooltip never covers the target and stays on screen`, overlapFree, notes.join('; '));
    check(`Tour (${name}): background scroll locked while open, restored after`, locked && wheelBlocked && restored, `locked ${locked}, wheel blocked ${wheelBlocked}, restored ${restored}`);
    await c.close();
  }

  // ---------- Leaving the tour's page ends the tour; task list scrolls (dark theme) ----------
  {
    const c = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: 'dark' });
    const p = await c.newPage();
    lastPage = p;
    watch(p);
    await p.goto(BASE);
    await p.getByRole('button', { name: /Majd/ }).first().click();
    await p.getByRole('button', { name: /Try with sample data/ }).first().click();
    await p.getByTestId('tour-card').waitFor({ timeout: 8000 });
    const backdropAlpha = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--tour-backdrop'));
    await p.evaluate(() => (location.hash = '#tasks'));
    await p.waitForTimeout(500);
    const tourGone = (await p.getByTestId('tour').count()) === 0;
    const unlocked = await p.evaluate(() => !document.documentElement.classList.contains('tour-lock'));
    const grid = p.getByRole('grid', { name: 'Tasks' });
    const box = await grid.boundingBox();
    await p.mouse.move(box.x + 200, box.y + 200);
    await p.mouse.wheel(0, 600);
    await p.waitForTimeout(400);
    const scrolled = await p.evaluate(() => document.querySelector('[role=grid]').scrollTop > 100);
    check('Navigating away during the tour ends it and the task list scrolls', tourGone && unlocked && scrolled, `tour closed ${tourGone}, unlocked ${unlocked}, scrolled ${scrolled}`);
    check('Tour backdrop is clearly visible in the dark theme', /\/ 0?\.7\d?\)/.test(backdropAlpha), backdropAlpha.trim());
    await c.close();
  }

  // ---------- Theme toggle, no flash, Hikma red dot ----------
  {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });
    const p = await c.newPage();
    watch(p);
    await p.goto(BASE);
    await p.getByRole('button', { name: /Dania/ }).first().click();
    await p.getByRole('button', { name: /Try with sample data/ }).first().click();
    await p.getByRole('button', { name: 'Skip tour' }).click({ timeout: 6000 }).catch(() => {});
    // Every wordmark (text and dot) on screen: one colour string if all are Hikma red.
    const dot = () => p.evaluate(() => [...new Set([...document.querySelectorAll('.hikma-wordmark, .hikma-dot')].map((e) => getComputedStyle(e).color))].join(' + '));
    const lightDot = await dot();
    const isDark = () => p.evaluate(() => document.documentElement.classList.contains('dark'));
    const followsOs = !(await isDark());
    const toggles = await p.getByTestId('theme-toggle').count();
    await p.getByTestId('theme-toggle').click();
    await p.waitForTimeout(200);
    const darkNow = await isDark();
    const darkDot = await dot();
    const stored = await p.evaluate(() => localStorage.getItem('labeling-hub-theme'));
    check('Single sun/moon theme toggle switches and remembers the choice', followsOs && toggles === 1 && darkNow && stored === 'dark', `toggles ${toggles}, stored ${stored}`);
    check('Hikma wordmark and dot stay red in light and dark themes', lightDot === 'rgb(255, 92, 87)' && darkDot === 'rgb(255, 92, 87)', `${lightDot} / ${darkDot}`);
    // No flash: with the app bundle blocked, the inline script alone must apply the saved theme.
    await p.route(/\/assets\/.*\.js$/, (r) => r.abort());
    await p.reload({ waitUntil: 'domcontentloaded' });
    const preDark = await isDark();
    await p.unroute(/\/assets\/.*\.js$/);
    check('Saved theme is applied before the app loads (no theme flash)', preDark);
    await p.reload();
    await p.goto(BASE + '#settings');
    await p.screenshot({ path: join(tmp, 'settings.png') });
    await p.getByRole('switch', { name: /Follow system theme/ }).click();
    await p.waitForTimeout(200);
    check('“Follow system” can be restored in Settings', !(await isDark()) && (await p.evaluate(() => localStorage.getItem('labeling-hub-theme'))) === null);
    await c.close();
  }

  // ---------- CMC lifecycle + deliverable quick edit ----------
  {
    const { ctx: c, page: p } = await start(browser, 'Ghaith');
    await p.goto(BASE + '#my-day');
    await p.locator('[data-tour="kpis"]').waitFor();
    const s = await state(p);
    const mineT = Object.values(s.tasks).filter((t) => t.assignee === 'Ghaith');
    const finished = (t) => ['Completed', 'Dropped', 'Completed - Dropped', 'On-hold', 'Completed - On hold', 'Already Fulfilled'].includes(t.status) || t.m.uploaded;
    const anyStep = (t) => Object.keys(t.m).length > 0;
    const planned = mineT.filter((t) => !finished(t) && !anyStep(t)).length;
    const kPlanned = await kpi(p, 'Awaiting CMC');
    const kActive = await kpi(p, 'Active');
    const active = mineT.filter((t) => !finished(t) && anyStep(t)).length;
    check('Awaiting CMC is shown separately and excluded from Active', kPlanned === planned && kActive === active, `awaiting CMC ${kPlanned}/${planned}, active ${kActive}/${active}`);

    await p.goto(BASE + '#tasks');
    const chip = p.locator('[role="row"] [role="listitem"] button').first();
    await chip.waitFor({ timeout: 8000 });
    const lbl = await chip.getAttribute('aria-label');
    await chip.click();
    const pop = p.locator('[data-radix-popper-content-wrapper]').last();
    const action = pop.getByRole('button', { name: /^(Start|Mock-up cycle|Send for review|Complete|Reopen)$/ }).first();
    const actionName = (await action.textContent()).trim();
    const before2 = await state(p);
    await action.click();
    await p.waitForTimeout(300);
    const after2 = await state(p);
    const changedT = Object.values(after2.tasks).filter((t) => JSON.stringify(t.dl ?? {}) !== JSON.stringify(before2.tasks[t.appId].dl ?? {}));
    const t2 = changedT[0];
    const changedKeys = t2 ? Object.keys({ ...(t2.dl ?? {}), ...(before2.tasks[t2.appId].dl ?? {}) }).filter((k2) => JSON.stringify(t2.dl?.[k2]) !== JSON.stringify(before2.tasks[t2.appId].dl?.[k2])) : [];
    check('Deliverable quick edit changes only that deliverable, with history', changedT.length === 1 && changedKeys.length === 1 && t2.history.at(-1).field === `dl.${changedKeys[0]}` && t2.status === before2.tasks[t2.appId].status, `${lbl} → ${actionName}`);
    // Chip row under the product name scrolls left/right.
    await p.keyboard.press('Escape');
    const crow = p.locator('[role=row] [data-testid=chip-row]').filter({ has: p.getByRole('button', { name: 'Scroll deliverables right' }) }).first();
    let rowScrolls = false;
    if (await crow.count()) {
      await crow.getByRole('button', { name: 'Scroll deliverables right' }).click();
      await p.waitForTimeout(600);
      rowScrolls = (await crow.locator('[role=list]').evaluate((e) => e.scrollLeft)) > 20;
    }
    check('Deliverable chips under the product name scroll left/right', rowScrolls);
    // Deliverables tab: quantity on the left under the name, status control on the right.
    await p.locator('[role=row]').nth(1).click();
    await p.getByRole('tab', { name: /Deliverables/ }).click();
    const drow = p.locator('[data-testid^=deliverable-row-]').first();
    await drow.waitFor();
    const layout = await drow.evaluate((li) => {
      const qty = li.querySelector('[aria-label$="quantity"]').getBoundingClientRect();
      const st = li.querySelector('[aria-label*="Edit status"], .text-fg-subtle').getBoundingClientRect();
      return qty.right < st.left;
    });
    check('Deliverables tab: quantity under the name, status on the right', layout);
    await p.goto(BASE + '#my-day');
    check('My Day shows “Currently working on” with deliverables', (await p.getByTestId('currently-working').count()) === 1);
    await c.close();
  }

  // ---------- Phones: nothing widens the page (an overflow makes mobile browsers zoom out) ----------
  {
    const widths = [];
    for (const u of ['Majd', 'Jomana']) {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const p = await c.newPage();
      lastPage = p;
      watch(p);
      await p.goto(BASE);
      await p.getByRole('button', { name: new RegExp(u) }).first().click();
      await p.getByRole('button', { name: /Try with sample data/ }).first().click();
      await p.getByText(/Imported 300 tasks/).first().waitFor({ timeout: 15000 });
      await p.waitForTimeout(800);
      for (const v of ['#my-day', '#tasks', '#board', '#calendar', '#dashboard', '#data']) {
        await p.evaluate((h) => (location.hash = h), v);
        await p.waitForTimeout(500);
        const w = await p.evaluate(() => innerWidth);
        if (w !== 390) widths.push(`${u} ${v}: ${w}px`);
      }
      await c.close();
    }
    check('Phone layout stays 390px wide on every main view (no zoom-out)', widths.length === 0, widths.join(', '));
  }

  // ---------- Supervisor = second reviewer: review queue on her home page ----------
  {
    const { ctx: c, page: p } = await start(browser, 'Jomana');
    await p.goto(BASE);
    await p.getByTestId('review-queue').waitFor({ timeout: 8000 });
    const landed = (await p.evaluate(() => location.hash)).startsWith('#my-day');
    const before = await kpi(p, 'Waiting for your review');
    const item = p.getByTestId('review-item').first();
    const name = (await item.getByTestId('review-product').textContent()).trim();
    const s0 = await state(p);
    const t0 = s0.tasks[await item.getAttribute('data-appid')];
    await item.getByRole('button', { name: /Review done/ }).click();
    await p.waitForTimeout(400);
    const after = await kpi(p, 'Waiting for your review');
    const t1 = (await state(p)).tasks[t0.appId];
    const today = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    const recorded = t1.m.srReceived?.date === today || Object.keys(t1.dl ?? {}).some((k) => t0.dl?.[k]?.status === 'In review' && t1.dl[k].status === 'In process' && t1.dl[k].reviewBackAt === today);
    check('Supervisor lands on her second-review queue', landed && before > 0, `${before} waiting`);
    check('“Review done” records the review and leaves the queue', after === before - 1 && recorded && t1.history.at(-1).by === 'Jomana Al Jazara', `${name}: ${before} → ${after}`);
    await c.close();
  }

  // ---------- New request: duplicate warning + deliverable quantities ----------
  {
    const { ctx: c, page: p } = await start(browser, 'Jomana');
    await p.goto(BASE + '#tasks');
    const s = await state(p);
    const ref = Object.values(s.tasks).find((t) => t.countries.length && t.submissionType);
    await p.getByRole('button', { name: 'New task' }).first().click();
    await p.locator('#nt-productName').fill(ref.productName);
    await p.locator('#nt-countries').fill(ref.countries[0]);
    await p.locator('#nt-submissionType').fill(ref.submissionType);
    await p.locator('button[title="Majd"][aria-pressed]').click();
    await p.locator('#nt-deadline').fill('2027-03-01');
    const warn = p.getByTestId('duplicate-warning');
    await warn.waitFor({ timeout: 4000 });
    const n0 = Object.keys(s.tasks).length;
    await p.getByRole('button', { name: 'Create task' }).click();
    await p.waitForTimeout(300);
    const blocked = Object.keys((await state(p)).tasks).length === n0;
    await p.getByLabel('SPC quantity').fill('2');
    await warn.getByRole('checkbox').check();
    await p.getByRole('button', { name: 'Create task' }).click();
    await p.waitForTimeout(400);
    const s2 = await state(p);
    const created = Object.values(s2.tasks).find((t) => !s.tasks[t.appId]);
    check('New request warns about duplicates and needs explicit confirmation', blocked && !!created && Object.keys(s2.tasks).length === n0 + 1, ref.productName);
    check('New request records deliverable quantities', created?.docs?.spc === 2, JSON.stringify(created?.docs ?? {}));
    await c.close();
  }
} catch (e) {
  await lastPage?.screenshot({ path: join(tmp, 'failure.png') }).catch(() => {});
  console.log('failure screenshot:', join(tmp, 'failure.png'));
  check('E2E run finished without exceptions', false, e.message.split('\n').slice(0, 3).join(' ') + ' @ ' + (e.stack.split('\n').find((l) => l.includes('e2e.mjs')) ?? ''));
} finally {
  await browser.close();
}

check('No network requests outside the app’s own origin', external.length === 0, external.slice(0, 3).join(', '));
check('No runtime errors in the console', errors.length === 0, errors.slice(0, 2).join(' | '));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
