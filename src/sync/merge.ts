// Field-level three-way merge with optimistic concurrency. Non-overlapping edits merge; the same
// field edited differently on both sides is a conflict for a person to resolve (or newest-wins
// when a policy explicitly allows it). Nothing is silently overwritten.
import { sameValue } from '@/domain/changes';
import type { FieldConflict } from './types';

export type ConflictPolicy = 'manual' | 'newest-wins';

export interface MergeInput {
  base: Record<string, unknown>;
  local: Record<string, unknown>;
  remote: Record<string, unknown>;
  localAt?: string;
  remoteAt?: string;
  policy?: ConflictPolicy;
}

export interface MergeOutput {
  merged: Record<string, unknown>;
  /** Fields to write to the remote side (local changes that won). */
  toRemote: string[];
  conflicts: FieldConflict[];
}

export function threeWayMerge({ base, local, remote, localAt, remoteAt, policy = 'manual' }: MergeInput): MergeOutput {
  const fields = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  const merged: Record<string, unknown> = {};
  const toRemote: string[] = [];
  const conflicts: FieldConflict[] = [];
  for (const f of fields) {
    const b = base[f];
    const l = local[f];
    const r = remote[f];
    const lChanged = !sameValue(l, b);
    const rChanged = !sameValue(r, b);
    if (!lChanged && !rChanged) merged[f] = b;
    else if (lChanged && !rChanged) {
      merged[f] = l;
      toRemote.push(f);
    } else if (!lChanged && rChanged) merged[f] = r;
    else if (sameValue(l, r)) merged[f] = l;
    else if (policy === 'newest-wins' && localAt && remoteAt) {
      if (localAt > remoteAt) {
        merged[f] = l;
        toRemote.push(f);
      } else merged[f] = r;
    } else {
      // Keep the remote value until a person decides; record both.
      merged[f] = r;
      conflicts.push({ field: f, base: b, local: l, remote: r });
    }
  }
  return { merged, toRemote, conflicts };
}

/** Optimistic concurrency: a write is accepted only against the version it was based on. */
export function checkVersion(baseVersion: number, currentVersion: number): 'ok' | 'stale' {
  return baseVersion === currentVersion ? 'ok' : 'stale';
}
