// Shared types for the Microsoft 365 sync design (see docs/M365-INTEGRATION.md).
// NOTE: nothing in src/sync talks to Microsoft 365. These are the pure, tested rules a backend
// (backend/ scaffold) will run. There is no live connection in this app.
import type { User } from '@/domain/types';

/** A record as stored in the system of record (SharePoint list item / central table). */
export interface SyncRecord {
  /** Permanent id: the App ID (never reused, never derived from row position). */
  id: string;
  /** Monotonic version (or SharePoint/Graph eTag) used for optimistic concurrency. */
  version: number;
  modifiedAt: string;
  modifiedBy: User | string;
  fields: Record<string, unknown>;
  /** Soft states: nothing is hard-deleted by sync. */
  archivedAt?: string;
  deletedAt?: string;
}

export interface FieldConflict {
  field: string;
  base: unknown;
  local: unknown;
  remote: unknown;
}
