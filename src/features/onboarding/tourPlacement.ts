// Pure geometry for the guided tour: where the spotlight goes (the target's live rect, clamped to
// the viewport) and where the tooltip card goes (next to the target, never covering it, always on
// screen). Kept free of the DOM so it can be unit-tested.

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Placement = 'bottom' | 'top' | 'right' | 'left' | 'center' | 'overlay-bottom' | 'overlay-top';

export interface CardPosition {
  left: number;
  top: number;
  width: number;
  placement: Placement;
}

export const right = (b: Box) => b.left + b.width;
export const bottom = (b: Box) => b.top + b.height;

export function intersects(a: Box, b: Box): boolean {
  return a.left < right(b) && right(a) > b.left && a.top < bottom(b) && bottom(a) > b.top;
}

/** Visible part of the target, padded, clamped to the viewport (so a tall target still shows a frame). */
export function spotlightBox(target: Box, vw: number, vh: number, pad = 8, inset = 4): Box {
  const l = Math.max(inset, target.left - pad);
  const t = Math.max(inset, target.top - pad);
  const r = Math.min(vw - inset, right(target) + pad);
  const b = Math.min(vh - inset, bottom(target) + pad);
  return { left: l, top: t, width: Math.max(0, r - l), height: Math.max(0, b - t) };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Card placement relative to the spotlight. Tries below, above, right, left (phones: below/above
 * at full width). When nothing fits beside a very large target, the card sits over the part of
 * the target farthest from its centre of interest (top edge), flagged as an overlay placement.
 */
export function placeCard(
  spot: Box | null,
  card: { width: number; height: number },
  vw: number,
  vh: number,
  opts: { phone?: boolean; margin?: number; gap?: number; bottomInset?: number; topInset?: number } = {},
): CardPosition {
  const margin = opts.margin ?? 12;
  const gap = opts.gap ?? 12;
  const topInset = opts.topInset ?? margin;
  const bottomLimit = vh - (opts.bottomInset ?? margin);
  const width = opts.phone ? vw - margin * 2 : Math.min(card.width, vw - margin * 2);
  const h = card.height;
  if (!spot) return { left: (vw - width) / 2, top: clamp((vh - h) / 2, topInset, Math.max(topInset, bottomLimit - h)), width, placement: 'center' };

  const centreX = spot.left + spot.width / 2;
  const hLeft = opts.phone ? margin : clamp(centreX - width / 2, margin, vw - width - margin);
  const candidates: CardPosition[] = [
    { left: hLeft, top: bottom(spot) + gap, width, placement: 'bottom' },
    { left: hLeft, top: spot.top - gap - h, width, placement: 'top' },
  ];
  if (!opts.phone) {
    const vTop = clamp(spot.top, topInset, Math.max(topInset, bottomLimit - h));
    candidates.push({ left: right(spot) + gap, top: vTop, width, placement: 'right' });
    candidates.push({ left: spot.left - gap - width, top: vTop, width, placement: 'left' });
  }
  const fits = (c: CardPosition) => c.left >= margin - 0.5 && c.left + c.width <= vw - margin + 0.5 && c.top >= topInset - 0.5 && c.top + h <= bottomLimit + 0.5;
  const ok = candidates.find(fits);
  if (ok) return ok;

  // Nothing fits beside it (target fills the screen): overlay inside the viewport, at whichever end
  // leaves more of the target visible.
  const spaceBelow = bottomLimit - bottom(spot);
  const spaceAbove = spot.top - topInset;
  const atBottom = spaceBelow >= spaceAbove;
  return {
    left: hLeft,
    top: atBottom ? Math.max(topInset, bottomLimit - h) : topInset,
    width,
    placement: atBottom ? 'overlay-bottom' : 'overlay-top',
  };
}
