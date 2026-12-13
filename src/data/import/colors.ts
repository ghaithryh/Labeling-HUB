// Maps Excel cell fill colours to deliverable statuses. Exact workbook colours map directly;
// close shades map by hue and are reported as "approximate" so a supervisor can confirm;
// anything else (red, grey, dark, unusual) is reported as unknown and never guessed.
import { DELIVERABLE_FILL } from '@/domain/deliverables';
import type { DeliverableStatus } from '@/domain/types';

export interface ColorMatch {
  status?: DeliverableStatus;
  kind: 'exact' | 'approximate' | 'unknown' | 'none';
  /** Normalised 6-digit uppercase hex, without '#'. */
  rgb?: string;
  family?: string;
}

/** Exact colours from the workbook legend (and their common Office variants). */
const EXACT: Record<string, DeliverableStatus> = {
  '7030A0': 'In process', // purple (Office "Purple")
  FFFF00: 'Mock-up cycle', // yellow
  '92D050': 'Completed', // light green
  '00B050': 'Completed', // green
  FA43CF: 'In review', // pink — with SR/PV
  FF66FF: 'In review',
  FF99FF: 'In review',
  FFC000: 'On hold', // orange — dropped / on hold (can't tell apart from colour alone)
  '00B0F0': 'Already fulfilled', // blue
};
for (const [s, hex] of Object.entries(DELIVERABLE_FILL)) if (hex && !EXACT[hex]) EXACT[hex] = s as DeliverableStatus;

export function normalizeRgb(v?: string): string | undefined {
  if (!v) return undefined;
  let h = v.replace(/^#/, '').toUpperCase();
  if (h.length === 8) h = h.slice(2); // ARGB → RGB
  return /^[0-9A-F]{6}$/.test(h) ? h : undefined;
}

function hsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return { h, s, l };
}

export function classifyFill(raw?: string): ColorMatch {
  const rgb = normalizeRgb(raw);
  if (!rgb || rgb === 'FFFFFF') return { kind: 'none', rgb };
  const exact = EXACT[rgb];
  if (exact) return { kind: 'exact', status: exact, rgb };
  const { h, s, l } = hsl(rgb);
  if (s < 0.25 || l < 0.18 || l > 0.93) return { kind: 'unknown', rgb, family: s < 0.25 ? 'grey' : l < 0.18 ? 'dark' : 'near-white' };
  let family: string;
  let status: DeliverableStatus | undefined;
  if (h >= 255 && h < 295) [family, status] = ['purple', 'In process'];
  else if (h >= 295 && h < 340) [family, status] = ['pink', 'In review'];
  else if (h >= 30 && h < 50) [family, status] = ['orange', 'On hold'];
  else if (h >= 50 && h < 70) [family, status] = ['yellow', 'Mock-up cycle'];
  else if (h >= 75 && h < 165) [family, status] = ['green', 'Completed'];
  else if (h >= 180 && h < 215) [family, status] = ['blue', 'Already fulfilled'];
  else family = h >= 340 || h < 30 ? 'red' : 'other';
  return status ? { kind: 'approximate', status, rgb, family } : { kind: 'unknown', rgb, family };
}

/** Pulls the fill colour out of a SheetJS cell style ({ patternType, fgColor: { rgb } }). */
export function fillOf(style: unknown): string | undefined {
  const s = style as { patternType?: string; fgColor?: { rgb?: string }; bgColor?: { rgb?: string } } | undefined;
  if (!s || !s.patternType || s.patternType === 'none') return undefined;
  return normalizeRgb(s.fgColor?.rgb ?? s.bgColor?.rgb);
}

/** Ranges with conditional formatting in a worksheet's XML (reported, not evaluated). */
export function conditionalFormattingRanges(sheetXml: string): string[] {
  const out: string[] = [];
  const re = /<conditionalFormatting[^>]*\ssqref="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sheetXml))) out.push(m[1]);
  return out;
}

/** True when an A1 range list (e.g. "N2:N400 P2:P9") touches a column letter. */
export function rangeTouchesColumn(sqref: string, col: string): boolean {
  const toNum = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const target = toNum(col);
  return sqref.split(/\s+/).some((r) => {
    const [a, b = a] = r.split(':');
    const ca = /^\$?([A-Z]+)/.exec(a)?.[1];
    const cb = /^\$?([A-Z]+)/.exec(b)?.[1];
    if (!ca || !cb) return false;
    return toNum(ca) <= target && target <= toNum(cb);
  });
}
