// Outbox for writes to Microsoft 365: each change is queued with the version it was based on,
// retried with exponential backoff on throttling/outages, parked on conflicts, and surfaced
// as "needs attention" on permanent errors. Pure state transitions — the backend drives them.

export type OpStatus = 'pending' | 'sending' | 'done' | 'conflict' | 'failed';

export interface SyncOp {
  id: string;
  recordId: string;
  baseVersion: number;
  patch: Record<string, unknown>;
  by: string;
  createdAt: string;
  attempts: number;
  status: OpStatus;
  nextAttemptAt?: string;
  lastError?: string;
}

export interface SendResult {
  /** HTTP status from Graph / the backend. */
  status: number;
  /** Seconds, from a Retry-After header. */
  retryAfter?: number;
  message?: string;
}

export const MAX_ATTEMPTS = 8;

/** 2s, 4s, 8s … capped at 15 min; Retry-After wins when present. */
export function backoffSeconds(attempts: number, retryAfter?: number): number {
  if (retryAfter && retryAfter > 0) return retryAfter;
  return Math.min(900, 2 ** Math.max(1, attempts));
}

export function applySendResult(op: SyncOp, res: SendResult, now: Date): SyncOp {
  const attempts = op.attempts + 1;
  if (res.status >= 200 && res.status < 300) return { ...op, attempts, status: 'done', nextAttemptAt: undefined, lastError: undefined };
  // 409 / 412: the record changed since baseVersion → never overwrite; a person resolves it.
  if (res.status === 409 || res.status === 412) return { ...op, attempts, status: 'conflict', lastError: res.message ?? 'Changed by someone else' };
  const transient = res.status === 429 || res.status === 408 || res.status >= 500 || res.status === 0;
  if (transient && attempts < MAX_ATTEMPTS) {
    const next = new Date(now.getTime() + backoffSeconds(attempts, res.retryAfter) * 1000).toISOString();
    return { ...op, attempts, status: 'pending', nextAttemptAt: next, lastError: res.message ?? `HTTP ${res.status}` };
  }
  return { ...op, attempts, status: 'failed', lastError: res.message ?? `HTTP ${res.status}` };
}

export function dueOps(ops: SyncOp[], now: Date): SyncOp[] {
  const t = now.toISOString();
  return ops.filter((o) => o.status === 'pending' && (!o.nextAttemptAt || o.nextAttemptAt <= t)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Overall status shown in the app's sync indicator. */
export function syncSummary(ops: SyncOp[]): { state: 'synced' | 'syncing' | 'retrying' | 'attention'; pending: number; conflicts: number; failed: number } {
  const pending = ops.filter((o) => o.status === 'pending' || o.status === 'sending').length;
  const conflicts = ops.filter((o) => o.status === 'conflict').length;
  const failed = ops.filter((o) => o.status === 'failed').length;
  const retrying = ops.some((o) => o.status === 'pending' && o.attempts > 0);
  const state = conflicts || failed ? 'attention' : retrying ? 'retrying' : pending ? 'syncing' : 'synced';
  return { state, pending, conflicts, failed };
}
