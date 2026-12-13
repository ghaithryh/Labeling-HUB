import { useEffect, useRef } from 'react';
import { useApp } from '@/store';
import { useReducedMotion } from '@/lib/useMedia';

const COLORS = ['#FF5C57', '#92D050', '#00B0F0', '#FFC000', '#FA43CF', '#1F2A44'];

/** A small canvas burst whenever a task becomes Completed (store.celebrate bumps). */
export function Confetti() {
  const celebrate = useApp((s) => s.celebrate);
  const enabled = useApp((s) => s.settings.confetti);
  const reduce = useReducedMotion();
  const ref = useRef<HTMLCanvasElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!enabled || reduce || !celebrate) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const ox = w / 2;
    const oy = h * 0.42;
    const parts = Array.from({ length: 90 }, () => {
      const a = Math.random() * Math.PI * 2;
      const v = 4 + Math.random() * 7;
      return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4, s: 5 + Math.random() * 5, c: COLORS[(Math.random() * COLORS.length) | 0] };
    });
    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, w, h);
      const alpha = Math.max(0, 1 - frame / 90);
      for (const p of parts) {
        p.vy += 0.25;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      if (frame < 90) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(tick);
    navigator.vibrate?.(12);
    return () => cancelAnimationFrame(raf);
  }, [celebrate, enabled, reduce]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[95] h-full w-full" />;
}
