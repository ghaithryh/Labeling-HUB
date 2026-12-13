import { describe, expect, it } from 'vitest';
import { bottom, intersects, placeCard, right, spotlightBox, type Box } from '@/features/onboarding/tourPlacement';

const card = { width: 360, height: 190 };
const VIEWPORTS = [
  { name: 'desktop', w: 1440, h: 900, phone: false },
  { name: 'tablet', w: 820, h: 1180, phone: false },
  { name: 'phone', w: 390, h: 844, phone: true },
];

function onScreen(c: { left: number; top: number; width: number }, h: number, vw: number, vh: number) {
  return c.left >= 0 && c.top >= 0 && c.left + c.width <= vw && c.top + h <= vh;
}

describe('tour placement', () => {
  it('keeps the spotlight on the target and clamps it to the viewport', () => {
    expect(spotlightBox({ left: 100, top: 200, width: 300, height: 80 }, 1440, 900)).toEqual({ left: 92, top: 192, width: 316, height: 96 });
    const tall = spotlightBox({ left: 0, top: -400, width: 1440, height: 2000 }, 1440, 900);
    expect(tall).toEqual({ left: 4, top: 4, width: 1432, height: 892 });
  });

  it('never covers the target and stays on screen across viewports and target positions', () => {
    for (const v of VIEWPORTS) {
      const targets: Box[] = [
        { left: 20, top: 70, width: v.w - 40, height: 120 }, // KPI row near the top
        { left: 20, top: v.h - 160, width: v.w - 40, height: 120 }, // near the bottom
        { left: v.w - 200, top: 12, width: 160, height: 40 }, // top-right chip
        { left: 0, top: 0, width: Math.min(260, v.w / 3), height: v.h }, // full-height sidebar
        { left: v.w / 2 - 150, top: v.h / 2 - 60, width: 300, height: 120 }, // centred
      ];
      for (const t of targets) {
        const spot = spotlightBox(t, v.w, v.h);
        const pos = placeCard(spot, card, v.w, v.h, { phone: v.phone, bottomInset: v.phone ? 84 : 12 });
        const cardBox = { left: pos.left, top: pos.top, width: pos.width, height: card.height };
        expect(onScreen(pos, card.height, v.w, v.h), `${v.name} ${JSON.stringify(t)}`).toBe(true);
        if (!pos.placement.startsWith('overlay')) expect(intersects(cardBox, spot), `${v.name} ${pos.placement} ${JSON.stringify(t)}`).toBe(false);
      }
    }
  });

  it('places the card next to the target (below when there is room, above otherwise)', () => {
    const below = placeCard(spotlightBox({ left: 300, top: 100, width: 400, height: 100 }, 1440, 900), card, 1440, 900);
    expect(below.placement).toBe('bottom');
    expect(below.top).toBeGreaterThanOrEqual(100 + 100 + 8);
    const above = placeCard(spotlightBox({ left: 300, top: 700, width: 400, height: 150 }, 1440, 900), card, 1440, 900);
    expect(above.placement).toBe('top');
    expect(above.top + card.height).toBeLessThanOrEqual(700 - 8);
    const side = placeCard(spotlightBox({ left: 0, top: 0, width: 240, height: 900 }, 1440, 900), card, 1440, 900);
    expect(side.placement).toBe('right');
    expect(side.left).toBeGreaterThanOrEqual(right({ left: 0, top: 0, width: 248, height: 0 }));
  });

  it('follows the target when it moves (e.g. after scrolling or a sidebar collapse)', () => {
    const a = placeCard(spotlightBox({ left: 280, top: 120, width: 600, height: 100 }, 1440, 900), card, 1440, 900);
    const b = placeCard(spotlightBox({ left: 80, top: 120, width: 600, height: 100 }, 1440, 900), card, 1440, 900);
    expect(a.left - b.left).toBe(200);
  });

  it('phone: full-width card above the bottom tab bar', () => {
    const spot = spotlightBox({ left: 12, top: 600, width: 366, height: 120 }, 390, 844);
    const pos = placeCard(spot, card, 390, 844, { phone: true, bottomInset: 84 });
    expect(pos.width).toBe(366);
    expect(pos.placement).toBe('top');
    expect(pos.top + card.height).toBeLessThanOrEqual(spot.top);
    expect(bottom({ ...pos, height: card.height })).toBeLessThanOrEqual(844 - 84);
  });
});

describe('theme bootstrap', () => {
  it('index.html applies the stored theme before the app loads, using the same storage key', async () => {
    const { readFileSync } = await import('node:fs');
    const { THEME_STORAGE_KEY } = await import('@/app/theme');
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const inline = html.indexOf(`localStorage.getItem('${THEME_STORAGE_KEY}')`);
    expect(inline).toBeGreaterThan(0);
    // runs before the module script
    expect(inline).toBeLessThan(html.indexOf('src="/src/main.tsx"'));
    expect(html).toContain("prefers-color-scheme: dark");
  });
});
