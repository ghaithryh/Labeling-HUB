import { lazy, Suspense, useEffect } from 'react';
import { useApp } from '@/store';
import { useRoute, navigate, type View } from './router';
import { homeView } from './nav';
import { Shell } from './Shell';
import { Welcome } from '@/features/onboarding/Welcome';
import { NoData } from '@/features/onboarding/NoData';
import { Tour } from '@/features/onboarding/Tour';
import { MyDay } from '@/features/my-day/MyDay';
import { TasksView } from '@/features/tasks/TasksView';
import { ProductOverlay } from '@/features/product/ProductOverlay';
import { Board } from '@/features/board/Board';
import { CalendarView } from '@/features/calendar/CalendarView';
import { TeamPlan } from '@/features/team/TeamPlan';
import { DataCenter } from '@/features/data/DataCenter';
import { SettingsView } from '@/features/settings/SettingsView';
import { MorePage } from '@/features/settings/MorePage';
import { Toaster } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/overlays';
import { CommandPalette } from '@/components/CommandPalette';
import { ShortcutsDialog, useGlobalShortcuts } from '@/components/Shortcuts';
import { NewTaskDialog, ReassignDialog } from '@/features/dashboard/NewTaskDialog';
import { SheetChooser, BusyOverlay } from '@/features/data/ImportDialogs';
import { Confetti } from '@/components/Confetti';
import { useThemeController } from './theme';
import { useBreakpoint } from '@/lib/useMedia';
import { isSupervisor } from '@/domain/permissions';
import { Skeleton } from '@/components/ui/primitives';
import { DASHBOARD_VIEWS_FALLBACK } from './fallbacks';
import { ErrorBoundary } from './ErrorBoundary';

const Dashboard = lazy(() => import('@/features/dashboard/Dashboard'));
const MyStats = lazy(() => import('@/features/dashboard/MyStats'));
const WeeklyReport = lazy(() => import('@/features/dashboard/WeeklyReport'));

const DOCKED_VIEWS: View[] = ['tasks', 'team'];
const WIDE_VIEWS: View[] = ['tasks', 'team', 'board'];

function Splash() {
  return (
    <div className="flex h-[100dvh] items-center justify-center bg-bg">
      <div className="w-64 space-y-3">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-4 w-48" />
      </div>
    </div>
  );
}

function ViewSwitch({ view }: { view: View }) {
  const user = useApp((s) => s.user);
  switch (view) {
    case 'my-day':
      return <MyDay />;
    case 'tasks':
      return <TasksView mode="mine" />;
    case 'team':
      return <TeamPlan />;
    case 'board':
      return <Board />;
    case 'calendar':
      return <CalendarView />;
    case 'dashboard':
      return isSupervisor(user) ? <Dashboard /> : <MyStats />;
    case 'stats':
      return <MyStats />;
    case 'report':
      return <WeeklyReport />;
    case 'data':
      return <DataCenter />;
    case 'settings':
      return <SettingsView />;
    case 'more':
      return <MorePage />;
    default:
      return <MyDay />;
  }
}

export function App() {
  useThemeController();
  const hydrated = useApp((s) => s.hydrated);
  const user = useApp((s) => s.user);
  const hasData = useApp((s) => s.order.length > 0);
  const route = useRoute();
  const bp = useBreakpoint();
  useGlobalShortcuts();

  const view: View = route.view ?? homeView(user);
  useEffect(() => {
    if (user && !route.view && !route.taskId) navigate(homeView(user), { replace: true });
  }, [user, route.view, route.taskId]);

  if (!hydrated) return <Splash />;

  const docked = bp === 'desktop' && DOCKED_VIEWS.includes(view);
  const body = !user ? (
    <Welcome />
  ) : (
    <Shell view={view} wide={hasData && WIDE_VIEWS.includes(view)}>
      {hasData || view === 'settings' || view === 'data' || view === 'more' ? (
        <ErrorBoundary resetKey={view}>
          <Suspense fallback={DASHBOARD_VIEWS_FALLBACK}>
            <ViewSwitch view={view} />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <NoData />
      )}
      {route.taskId && !docked && hasData && (
        <ErrorBoundary resetKey={route.taskId}>
          <ProductOverlay appId={route.taskId} />
        </ErrorBoundary>
      )}
    </Shell>
  );

  return (
    <TooltipProvider delayDuration={350}>
      {body}
      {user && <Tour />}
      <CommandPalette />
      <ShortcutsDialog />
      <NewTaskDialog />
      <ReassignDialog />
      <SheetChooser />
      <BusyOverlay />
      <Confetti />
      <Toaster />
    </TooltipProvider>
  );
}
