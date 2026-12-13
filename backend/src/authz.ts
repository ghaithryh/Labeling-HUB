// Server-side authorization for the Labeling Hub backend (NOT CONNECTED — see backend/README.md).
//
// This is the security boundary the static GitHub Pages app cannot provide. Every API call is
// authorized here from the *validated* Entra ID token (roles + object id), never from anything the
// browser says about itself. The front end mirrors these rules only to hide buttons.
//
// Dependency-free so it is unit-tested in tests/authz.test.ts together with the shared domain rules.
import { canEditField } from '@/domain/permissions';
import { SUPERVISOR, type Task, type User } from '@/domain/types';

/** Entra ID app roles (defined in the app registration manifest, assigned to security groups). */
export const ROLES = {
  admin: 'Labeling.Admin', // Labeling supervisor (Jumana) — the only role with workbook access
  member: 'Labeling.Member', // Labeling team members
  requester: 'Labeling.Requester', // RA / requesters — submit requests, see their own requests
  viewer: 'Labeling.Viewer', // read-only dashboards (management)
} as const;
export type Role = (typeof ROLES)[keyof typeof ROLES];

export interface Principal {
  /** Entra object id (oid claim) — the permanent identity used in the audit log. */
  oid: string;
  /** Display name, for the audit log only (never for decisions). */
  name: string;
  roles: readonly string[];
  /**
   * The labeling-team member this identity maps to, resolved server-side from the oid via the
   * MEMBER_DIRECTORY setting (never from a client header). Undefined for non-members.
   */
  member?: User;
}

export type Action =
  | 'task.read'
  | 'task.create'
  | 'task.update'
  | 'task.assign'
  | 'task.archive'
  | 'task.restore'
  | 'task.purge'
  | 'cmc.confirm'
  | 'review.resolve'
  | 'request.submit'
  | 'request.readOwn'
  | 'request.triage'
  | 'workbook.import'
  | 'workbook.direct'
  | 'sync.status'
  | 'sync.retry'
  | 'conflict.resolve'
  | 'audit.read'
  | 'settings.admin';

/** The permissions matrix (docs/M365-INTEGRATION.md §Permissions). */
export const MATRIX: Record<Action, readonly Role[]> = {
  'task.read': [ROLES.admin, ROLES.member, ROLES.viewer],
  'task.create': [ROLES.admin],
  'task.update': [ROLES.admin, ROLES.member], // members: field-level check below
  'task.assign': [ROLES.admin],
  'task.archive': [ROLES.admin],
  'task.restore': [ROLES.admin],
  'task.purge': [], // never via the API: permanent deletion is a manual, two-person SharePoint action
  'cmc.confirm': [ROLES.admin],
  'review.resolve': [ROLES.admin],
  'request.submit': [ROLES.admin, ROLES.member, ROLES.requester],
  'request.readOwn': [ROLES.admin, ROLES.member, ROLES.requester],
  'request.triage': [ROLES.admin],
  'workbook.import': [ROLES.admin],
  'workbook.direct': [ROLES.admin],
  'sync.status': [ROLES.admin, ROLES.member],
  'sync.retry': [ROLES.admin],
  'conflict.resolve': [ROLES.admin],
  'audit.read': [ROLES.admin],
  'settings.admin': [ROLES.admin],
};

export function hasRole(p: Principal, role: Role): boolean {
  return p.roles.includes(role);
}

export function isAdmin(p: Principal): boolean {
  return hasRole(p, ROLES.admin);
}

export interface Decision {
  allow: boolean;
  reason: string;
}

const deny = (reason: string): Decision => ({ allow: false, reason });
const allow: Decision = { allow: true, reason: 'ok' };

/** Coarse check: may this principal perform the action at all? */
export function authorize(p: Principal | null, action: Action): Decision {
  if (!p) return deny('unauthenticated');
  const roles = MATRIX[action];
  if (!roles.some((r) => p.roles.includes(r))) return deny(`role required: ${roles.join(' or ') || 'none (not available via the API)'}`);
  return allow;
}

/** Fields a member can never write, even on their own task. */
const ADMIN_ONLY_FIELDS = new Set(['assignee', 'm.cmcReceived', 'archived', 'appId', 'version', 'sourceRow']);

/**
 * Field-level check for PATCH /api/tasks/{appId}. Admins may write any field. Members may write
 * fields on tasks assigned to them (and deliverables assigned to them), via the same shared rule
 * the app uses — but resolved from the server-side identity, and with admin-only fields enforced
 * here as well.
 */
export function authorizeFieldWrite(p: Principal | null, task: Pick<Task, 'assignee' | 'dl'>, field: string, value?: unknown): Decision {
  const coarse = authorize(p, 'task.update');
  if (!coarse.allow) return coarse;
  if (isAdmin(p!)) return allow;
  if (ADMIN_ONLY_FIELDS.has(field)) return deny(`only ${ROLES.admin} may change ${field}`);
  const member = p!.member;
  if (!member) return deny('identity is not mapped to a labeling-team member');
  // The shared rule treats the supervisor's *name* as all-powerful. Server side, supervisor rights
  // come from the Admin role only, so a member record that happens to carry that name gets none.
  if (member === SUPERVISOR) return deny(`supervisor rights require the ${ROLES.admin} role`);
  if (canEditField(member, task, field, value)) return allow;
  return deny(task.assignee ? `assigned to ${task.assignee}` : 'unassigned task');
}

/** Validate that a whole patch is allowed; returns the first denial. */
export function authorizePatch(p: Principal | null, task: Pick<Task, 'assignee' | 'dl'>, changes: Record<string, unknown>): Decision {
  const fields = Object.keys(changes);
  if (!fields.length) return deny('empty patch');
  for (const f of fields) {
    const d = authorizeFieldWrite(p, task, f, changes[f]);
    if (!d.allow) return d;
  }
  return allow;
}
