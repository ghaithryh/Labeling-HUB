import { Keyboard, Monitor, Moon, PartyPopper, Presentation, Sun, UserRound, Compass, CalendarClock, ShieldCheck } from 'lucide-react';
import { useApp } from '@/store';
import { useUI } from '@/store/ui';
import { Button, Card, CardHeader, Input, Segmented, Switch } from '@/components/ui/primitives';
import { Avatar } from '@/components/Avatar';
import { navigate } from '@/app/router';
import type { ThemeMode } from '@/store/types';

function NumberSetting({ id, label, hint, value, min, max, onChange }: { id: string; label: string; hint: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <label htmlFor={id} className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-fg-muted">{hint}</span>
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n));
          }}
          className="h-10 w-20 text-right"
        />
        <span className="text-xs text-fg-muted">days</span>
      </div>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-xs text-fg-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function SettingsView() {
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const user = useApp((s) => s.user);
  const presentation = useApp((s) => s.presentation);
  const set = useUI((s) => s.set);

  return (
    <div className="mx-auto max-w-[760px] px-3 pb-10 pt-4 sm:px-6 sm:pt-6">
      <h2 className="mb-4 text-2xl font-semibold tracking-tight">Settings</h2>
      <div className="space-y-4">
        <Card>
          <CardHeader title="Appearance" icon={<Sun className="h-4 w-4" />} />
          <div className="divide-y divide-line px-4 pb-2 sm:px-5">
            <Row label="Theme">
              <Segmented<ThemeMode>
                value={settings.theme}
                onChange={(v) => setSettings({ theme: v })}
                options={[
                  { value: 'light', label: <span className="flex items-center gap-1.5"><Sun className="h-3.5 w-3.5" />Light</span> },
                  { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon className="h-3.5 w-3.5" />Dark</span> },
                  { value: 'system', label: <span className="flex items-center gap-1.5"><Monitor className="h-3.5 w-3.5" />System</span> },
                ]}
              />
            </Row>
            <Row label="Confetti when a task is completed" hint="A small burst. Always off when your device asks for reduced motion.">
              <Switch id="set-confetti" checked={settings.confetti} onChange={(v) => setSettings({ confetti: v })} label="Confetti" />
            </Row>
            <Row label="Presentation mode" hint="Hides edit controls, enlarges charts and auto-cycles the dashboard.">
              <Switch id="set-present" checked={presentation} onChange={(v) => useApp.getState().setPresentation(v)} label="Presentation mode" />
            </Row>
          </div>
        </Card>

        <Card>
          <CardHeader title="Time & thresholds" icon={<CalendarClock className="h-4 w-4" />} />
          <div className="divide-y divide-line px-4 pb-2 sm:px-5">
            <Row label="Count turnaround in working days" hint="Sunday–Thursday work week. Off = calendar days.">
              <Switch id="set-wd" checked={settings.workingDays} onChange={(v) => setSettings({ workingDays: v })} label="Working days" />
            </Row>
            <NumberSetting id="set-stale" label="Stale after" hint="No milestone recorded for this long → flagged “Stale”." value={settings.staleDays} min={1} max={120} onChange={(n) => setSettings({ staleDays: n })} />
            <NumberSetting id="set-follow" label="Follow up after" hint="Waiting on Design / SR / PV for this long → “Follow up”." value={settings.followUpDays} min={1} max={60} onChange={(n) => setSettings({ followUpDays: n })} />
            <NumberSetting id="set-due" label="Due soon within" hint="Deadline within this many days → “Due soon”." value={settings.dueSoonDays} min={1} max={60} onChange={(n) => setSettings({ dueSoonDays: n })} />
          </div>
        </Card>

        <Card>
          <CardHeader title="You" icon={<UserRound className="h-4 w-4" />} />
          <div className="px-4 pb-4 sm:px-5">
            <div className="flex items-center gap-3">
              <Avatar name={user} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{user ?? 'Nobody selected'}</div>
                <div className="text-xs text-fg-muted">Picking a name is for convenience, not security — anyone using this browser can switch.</div>
              </div>
              <Button variant="outline" size="sm" onClick={() => useApp.getState().setUser(undefined)}>
                Switch user
              </Button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => set({ tourOpen: true })}>
                <Compass className="h-4 w-4" /> Replay the tour
              </Button>
              <Button variant="outline" size="sm" className="hidden sm:inline-flex" onClick={() => set({ shortcutsOpen: true })}>
                <Keyboard className="h-4 w-4" /> Keyboard shortcuts
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigate('data')}>
                <Presentation className="h-4 w-4" /> Data & backup
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Privacy" icon={<ShieldCheck className="h-4 w-4" />} />
          <ul className="list-disc space-y-1 px-9 pb-4 text-sm text-fg-muted">
            <li>The Excel file is read inside this browser. Nothing is uploaded — there is no server, no analytics and no external requests.</li>
            <li>Data is stored only in this browser (IndexedDB). Other devices see changes only through exported files.</li>
            <li>Works offline once loaded. Install it from the browser menu (“Add to Home Screen”).</li>
          </ul>
          <p className="flex items-center gap-1.5 px-4 pb-4 text-xs text-fg-subtle sm:px-5">
            <PartyPopper className="h-3.5 w-3.5" /> Labeling Hub · Phase 1 · build {__BUILD_DATE__}
          </p>
        </Card>
      </div>
    </div>
  );
}
