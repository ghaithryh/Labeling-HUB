// Renders public/favicon.svg into the PNG icons the PWA manifest and iOS need.
// Usage: npm run icons   (uses the pre-installed Playwright Chromium)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Playwright is pre-installed globally in CI images / dev boxes; not a project dependency.
const { chromium } = require('playwright');
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const svg = readFileSync(resolve(root, 'public/favicon.svg'), 'utf8');
const targets = [
  { file: 'icon-192.png', size: 192, pad: 0 },
  { file: 'icon-512.png', size: 512, pad: 0 },
  { file: 'apple-touch-icon.png', size: 180, pad: 0, square: true },
  { file: 'icon-maskable-512.png', size: 512, pad: 0.18, square: true },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  const inner = Math.round(t.size * (1 - t.pad * 2));
  // Maskable / apple icons: full-bleed coral background, artwork in the safe zone.
  const body = t.square
    ? `<div style="width:${t.size}px;height:${t.size}px;background:#FF5C57;display:grid;place-items:center">${svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div>`
    : svg.replace('<svg ', `<svg width="${t.size}" height="${t.size}" `);
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${body}</body></html>`);
  await page.screenshot({ path: resolve(root, 'public/icons', t.file), omitBackground: !t.square, clip: { x: 0, y: 0, width: t.size, height: t.size } });
  console.log('wrote', t.file);
}
await browser.close();
