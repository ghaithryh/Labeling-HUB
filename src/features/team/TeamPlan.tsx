import { TasksView } from '../tasks/TasksView';

/** The "old Excel", but readable: every task, grouped and filterable. Members are read-only. */
export function TeamPlan() {
  return <TasksView mode="team" />;
}
