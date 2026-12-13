import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useApp, usePrefs } from '@/store';
import { useUI } from '@/store/ui';
import { navigate } from '@/app/router';
import { homeView } from '@/app/nav';
import { isSupervisor } from '@/domain/permissions';
import { Button } from '@/components/ui/primitives';
import { useBreakpoint } from '@/lib/useMedia';

interface Step {
  target?: string;
  title: string;
  body: string;
}

function stepsFor(sup: boolean, phone: boolean): Step[] {
  return [
    sup
      ? { target: 'kpis', title: 'Your team at a glance', body: 'Headline numbers, workload per member and where tasks are waiting — Design, SR, PV, RA or us. Tap any bar to open that plan.' }
      : { target: 'kpis', title: 'This is your day', body: 'Your active, overdue and due-soon tasks. Every number is a shortcut — tap it to see the list behind it.' },
    sup
      ? { target: phone ? undefined : 'sidebar', title: 'Every view, one plan', body: 'Team Plan for bulk edits, Board for stages, Calendar for deadlines. Members edit their own tasks; you assign, create and merge.' }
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

function useRect(target: string | undefined, step: number) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const measure = useCallback(() => {
    if (!target) return setRect(null);
    const els = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`));
    const el = els.find((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!el) return setRect(null);
    el.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    setRect(el.getBoundingClientRect());
  }, [target]);
  useLayoutEffect(() => {
    const t = window.setTimeout(measure, 60);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
    };
  }, [measure, step]);
  return rect;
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
  const rect = useRect(open ? step?.target : undefined, i);

  // First run: open once a name is picked and a plan is loaded.
  useEffect(() => {
    if (hydrated && user && hasData && !prefs.tourDone && !open) {
      const t = window.setTimeout(() => set({ tourOpen: true }), 500);
      return () => window.clearTimeout(t);
    }
  }, [hydrated, user, hasData, prefs.tourDone, open, set]);

  useEffect(() => {
    if (open) {
      setI(0);
      navigate(homeView(user));
    }
  }, [open, user]);

  const close = () => {
    set({ tourOpen: false });
    if (user) useApp.getState().setPrefs(user, (p) => ({ ...p, tourDone: true }));
  };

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

  if (!open || !step) return null;

  const pad = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardW = Math.min(360, vw - 24);
  let cardStyle: React.CSSProperties;
  if (bp === 'phone' || !rect) {
    cardStyle = rect || bp === 'phone' ? { left: 12, right: 12, bottom: `calc(84px + env(safe-area-inset-bottom))` } : { left: (vw - cardW) / 2, top: Math.max(24, vh / 2 - 120), width: cardW };
    // Phone: card at the bottom, unless the highlighted element sits in the lower half.
    if (bp === 'phone' && rect && rect.top + rect.height / 2 > vh / 2) cardStyle = { left: 12, right: 12, top: 72 };
  } else {
    const below = rect.bottom + pad + 12;
    const fitsBelow = below + 200 < vh;
    const left = Math.min(Math.max(12, rect.left), vw - cardW - 12);
    const rightOf = rect.right + 16;
    if (rect.height > vh * 0.5 && rightOf + cardW < vw) cardStyle = { left: rightOf, top: Math.max(24, rect.top + 40), width: cardW };
    else cardStyle = fitsBelow ? { left, top: below, width: cardW } : { left, top: Math.max(12, rect.top - pad - 212), width: cardW };
  }

  return createPortal(
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-2xl ring-2 ring-brand-500 transition-all duration-200 motion-reduce:transition-none"
          style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: '0 0 0 9999px rgb(15 20 35 / 0.55)' }}
        />
      ) : (
        <div className="absolute inset-0 bg-ink-900/55" />
      )}
      <div className="absolute inset-0" onClick={close} aria-hidden />
      <div className="absolute rounded-2xl border border-line bg-surface p-4 shadow-pop animate-pop-in" style={cardStyle}>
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
        <p className="mt-1 text-sm leading-relaxed text-fg-muted">{step.body}</p>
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
