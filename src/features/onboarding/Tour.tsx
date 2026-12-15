import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useApp, usePrefs } from '@/store';
import { useUI } from '@/store/ui';
import { navigate, useRoute } from '@/app/router';
import { homeView } from '@/app/nav';
import { isSupervisor } from '@/domain/permissions';
import { Button } from '@/components/ui/primitives';
import { useBreakpoint } from '@/lib/useMedia';
import { placeCard, spotlightBox, type Box } from './tourPlacement';

interface Step {
  target?: string;
  title: string;
  body: string;
}

function stepsFor(sup: boolean, phone: boolean): Step[] {
  return [
    sup
      ? { target: 'needs-action', title: 'Your review queue', body: 'Work the team has sent you for second review (SR), oldest first. Open one to check it, then tap “Review done — today”: the date is recorded and the work goes back to the team. Ctrl/Cmd+Z undoes.' }
      : { target: 'kpis', title: 'This is your day', body: 'Your active, overdue and due-soon tasks. Every number is a shortcut — tap it to see the list behind it.' },
    sup
      ? { target: phone ? undefined : 'sidebar', title: 'Every view, one plan', body: 'Dashboard for workload and bottlenecks, Team Plan for bulk edits, Board for stages, Calendar for deadlines. Members edit their own tasks; you review, assign, create and merge.' }
      : { target: 'needs-action', title: 'One tap to record progress', body: 'Tasks waiting on you, with the next step ready. Tap “— today” to record it; the stage, board and KPIs update instantly. Ctrl/Cmd+Z undoes.' },
    { target: 'search', title: 'Find anything', body: phone ? 'Search products, jump to overdue work or switch user from here.' : 'Press Ctrl/Cmd+K to jump to any product, filter overdue tasks or switch user. Press ? for all shortcuts.' },
    { target: 'user-chip', title: 'Who’s using this device', body: 'Your name is for convenience, not security. Switch user and theme here.' },
    {
      title: 'Share without a server',
      body: sup
        ? 'Everything stays in this browser. In Data, merge the update files your team sends, then export the master .xlsx and share it.'
        : 'Everything stays in this browser. In Data, tap “Export my updates” and send the small file to Jomana. Import the master .xlsx she shares to refresh.',
    },
  ];
}

/**
 * Follows the target element live: finds it (waiting for the view to render), scrolls it into
 * view once per step, then re-reads its rect every animation frame while the tour is open, so the
 * spotlight stays glued to it through scrolling, resize, zoom, sidebar collapse and layout shifts.
 */
function useTrackedRect(target: string | undefined, step: number, reduceMotion: boolean) {
  const [rect, setRect] = useState<Box | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  useLayoutEffect(() => {
    let raf = 0;
    let el: HTMLElement | null = null;
    let scrolled = false;
    let last = '';
    const started = performance.now();
    const find = () => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`));
      return (
        els.find((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }) ?? null
      );
    };
    const tick = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (!target) {
        const key = `none|${vw}|${vh}`;
        if (key !== last) {
          last = key;
          setRect(null);
          setViewport({ w: vw, h: vh });
        }
      } else {
        if (!el || !el.isConnected) el = find();
        if (el && !scrolled) {
          scrolled = true;
          el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
        }
        const r = el?.getBoundingClientRect();
        const box = r && r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
        // Give the view up to 1.5 s to render the target before falling back to a centred card.
        const key = box ? `${Math.round(box.left)}|${Math.round(box.top)}|${Math.round(box.width)}|${Math.round(box.height)}|${vw}|${vh}` : performance.now() - started > 1500 ? `none|${vw}|${vh}` : last;
        if (key !== last) {
          last = key;
          setRect(box);
          setViewport({ w: vw, h: vh });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    setRect(null);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, step, reduceMotion]);
  return { rect, viewport };
}

/** While the tour is open the page can't scroll (programmatic scrolling to targets still works). */
function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.classList.add('tour-lock');
    return () => root.classList.remove('tour-lock');
  }, [active]);
}

export function Tour() {
  const user = useApp((s) => s.user);
  const hasData = useApp((s) => s.order.length > 0);
  const hydrated = useApp((s) => s.hydrated);
  const prefs = usePrefs();
  const open = useUI((s) => s.tourOpen);
  const set = useUI((s) => s.set);
  const bp = useBreakpoint();
  const [i, setI] = useState(0);
  const steps = stepsFor(isSupervisor(user), bp === 'phone');
  const step = steps[i];
  const reduce = !!useReducedMotion();
  const { rect, viewport } = useTrackedRect(open ? step?.target : undefined, i, reduce);
  const cardRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(190);
  useScrollLock(open);

  // First run: open once a name is picked and a plan is loaded.
  useEffect(() => {
    if (hydrated && user && hasData && !prefs.tourDone && !open) {
      const t = window.setTimeout(() => set({ tourOpen: true }), 500);
      return () => window.clearTimeout(t);
    }
  }, [hydrated, user, hasData, prefs.tourDone, open, set]);

  const settled = useRef(false);
  useEffect(() => {
    settled.current = false;
    if (open) {
      setI(0);
      navigate(homeView(user));
    }
  }, [open, user]);

  const close = () => {
    set({ tourOpen: false });
    if (user) useApp.getState().setPrefs(user, (p) => ({ ...p, tourDone: true }));
  };

  // The tour lives on the home view. Leaving it (keyboard shortcut, back button, link) ends the
  // tour, so it can never keep another page locked.
  const route = useRoute();
  useEffect(() => {
    if (!open) return;
    const home = route.view === homeView(user) && !route.taskId;
    if (home) settled.current = true;
    else if (settled.current) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, route.view, route.taskId, user]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') setI((x) => Math.min(x + 1, steps.length - 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(x - 1, 0));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, steps.length]);

  // Measure the real card height so placement never overlaps the target.
  useLayoutEffect(() => {
    const h = cardRef.current?.offsetHeight;
    if (h && Math.abs(h - cardH) > 1) setCardH(h);
  });

  // Wheel / touch on the dimmed backdrop must not scroll anything underneath.
  useEffect(() => {
    const el = overlayRef.current;
    if (!open || !el) return;
    const stop = (e: Event) => {
      if (cardRef.current?.contains(e.target as Node)) return;
      e.preventDefault();
    };
    el.addEventListener('wheel', stop, { passive: false });
    el.addEventListener('touchmove', stop, { passive: false });
    return () => {
      el.removeEventListener('wheel', stop);
      el.removeEventListener('touchmove', stop);
    };
  }, [open, i]);

  // Keyboard focus moves into the card and returns afterwards.
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => cardRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(t);
      prev?.focus?.();
    };
  }, [open]);

  if (!open || !step) return null;

  const phone = bp === 'phone';
  const spot = rect ? spotlightBox(rect, viewport.w, viewport.h) : null;
  const pos = placeCard(spot, { width: 360, height: cardH }, viewport.w, viewport.h, { phone, bottomInset: phone ? 84 : 12 });
  const cardStyle: React.CSSProperties = { left: pos.left, top: pos.top, width: pos.width };

  return createPortal(
    <div ref={overlayRef} className="fixed inset-0 z-[90] overscroll-none" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body" data-testid="tour">
      {spot ? (
        <div
          data-testid="tour-spotlight"
          className="pointer-events-none absolute rounded-2xl ring-2 ring-brand-500"
          style={{ left: spot.left, top: spot.top, width: spot.width, height: spot.height, boxShadow: '0 0 0 9999px var(--tour-backdrop)' }}
        />
      ) : (
        <div className="absolute inset-0" style={{ background: 'var(--tour-backdrop)' }} />
      )}
      <div className="absolute inset-0" onClick={close} aria-hidden />
      <div
        ref={cardRef}
        tabIndex={-1}
        data-testid="tour-card"
        data-placement={pos.placement}
        data-target={step.target ?? ''}
        className="absolute rounded-2xl border border-line bg-surface p-4 shadow-pop outline-none animate-pop-in motion-reduce:animate-none"
        style={cardStyle}
      >
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs font-semibold text-brand-700 dark:text-brand-300">
            Step {i + 1} of {steps.length}
          </span>
          <button onClick={close} aria-label="Skip tour" className="-mr-2 grid h-9 w-9 place-items-center rounded-lg text-fg-muted hover:bg-surface-2">
            <X className="h-4 w-4" />
          </button>
        </div>
        <h2 id="tour-title" className="text-base font-semibold">
          {step.title}
        </h2>
        <p id="tour-body" className="mt-1 text-sm leading-relaxed text-fg-muted">
          {step.body}
        </p>
        <div className="mt-3 flex items-center gap-2">
          <div className="mr-auto flex gap-1" aria-hidden>
            {steps.map((_, k) => (
              <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-5 bg-brand-500' : 'w-1.5 bg-line-strong'}`} />
            ))}
          </div>
          {i > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setI(i - 1)} aria-label="Previous step">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          {i < steps.length - 1 ? (
            <Button variant="primary" size="sm" onClick={() => setI(i + 1)}>
              Next <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={close}>
              Get started
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
