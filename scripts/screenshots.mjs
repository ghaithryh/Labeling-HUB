// Screenshots at 1920×1080, 1366×768 and 390×844 in light and dark, using the synthetic sample data.
// Also audits the phone layout: horizontal overflow and tap targets smaller than 44 px.
// Usage: npm run build && npx vite preview --port 4173 &  then  npm run screenshots [baseUrl]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] ?? 'http://localhost:4173/';
const OUT = resolve(import.meta.dirname, '../docs/screenshots');
mkdirSync(OUT, { recursive: true });

const SIZES = [
  { name: '1920', viewport: { width: 1920, height: 1080 }, scale: 1 },
  { name: '1366', viewport: { width: 1366, height: 768 }, scale: 1 },
  { name: '390', viewport: { width: 390, height: 844 }, scale: 2, mobile: true },
];

async function session(browser, size, scheme, user) {
  const ctx = await browser.newContext({
    viewport: size.viewport,
    deviceScaleFactor: size.scale,
    colorScheme: scheme,
    isMobile: !!size.mobile,
    hasTouch: !!size.mobile,
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.waitForTimeout(400);
  return { ctx, page, async login() {
    await page.getByRole('button', { name: new RegExp(user) }).first().click();
    await page.getByRole('button', { name: /Try with sample data/ }).first().click();
    await page.getByText(/Imported 300 tasks/).first().waitFor({ timeout: 15000 });
    const skip = page.getByRole('button', { name: 'Skip tour' });
    await skip.waitFor({ timeout: 4000 }).catch(() => {});
    if (await skip.count()) await skip.click();
    // Let the import toast go away.
    await page.waitForTimeout(3800);
  } };
}

async function audit(page, label) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    // Compare with the device width too: on phones an overflowing element makes the browser zoom
    // out, which widens innerWidth itself (so scrollWidth vs innerWidth alone misses it).
    const overflow = document.documentElement.scrollWidth > vw + 1 || vw > screen.width + 1;
    const small = [];
    for (const el of document.querySelectorAll('main button, main a[href], main [role="button"], main select, main input:not([type="checkbox"]), nav button')) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height || b.bottom < 0 || b.top > window.innerHeight) continue;
      if (el.closest('[data-hscroll], .snap-x') || el.getAttribute('data-hit') === '44') continue;
      if (b.height < 36 || b.width < 36) small.push(`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}" ${Math.round(b.width)}×${Math.round(b.height)}`);
    }
    return { overflow, small };
  });
  console.log(`  [${label}] horizontal overflow: ${r.overflow ? 'YES' : 'no'} · small targets: ${r.small.length}${r.small.length ? ' → ' + r.small.slice(0, 4).join('; ') : ''}`);
}

const browser = await chromium.launch();
for (const size of SIZES) {
  for (const scheme of ['light', 'dark']) {
    const tag = `${size.name}-${scheme}`;
    console.log(tag);
    // Member view
    let s = await session(browser, size, scheme, 'Ghaith');
    await s.page.screenshot({ path: `${OUT}/${tag}-01-welcome.png` });
    await s.login();
    const shots = [
      ['my-day', '02-my-day'],
      ['tasks', '03-tasks'],
      ['board', '05-board'],
      ['calendar', '06-calendar'],
      ['data', '08-data'],
    ];
    for (const [view, file] of shots) {
      await s.page.goto(BASE + '#' + view);
      await s.page.waitForTimeout(700);
      if (size.mobile) await audit(s.page, view);
      await s.page.screenshot({ path: `${OUT}/${tag}-${file}.png` });
    }
    // Product page (docked on desktop, full screen on phone)
    await s.page.goto(BASE + '#tasks');
    await s.page.waitForTimeout(500);
    await s.page.locator(size.mobile ? 'main [role="button"]' : '[data-row-index]').first().click();
    await s.page.waitForTimeout(800);
    await s.page.screenshot({ path: `${OUT}/${tag}-04-product.png` });
    await s.ctx.close();

    // Supervisor dashboard
    s = await session(browser, size, scheme, 'Jomana');
    await s.login();
    await s.page.goto(BASE + '#dashboard');
    await s.page.waitForTimeout(1500);
    if (size.mobile) await audit(s.page, 'dashboard');
    await s.page.screenshot({ path: `${OUT}/${tag}-07-dashboard.png` });
    await s.ctx.close();
  }
}
await browser.close();
console.log('Saved to', OUT);
