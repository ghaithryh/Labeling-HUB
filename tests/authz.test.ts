import { describe, expect, it } from 'vitest';
import { authorize, authorizeFieldWrite, authorizePatch, MATRIX, ROLES, type Principal } from '../backend/src/authz';
import { MEMBERS, SUPERVISOR, type Task } from '@/domain/types';

const [m1, m2] = MEMBERS;
const admin: Principal = { oid: 'a', name: 'Admin', roles: [ROLES.admin] };
const member1: Principal = { oid: 'b', name: 'M1', roles: [ROLES.member], member: m1 };
const member2: Principal = { oid: 'c', name: 'M2', roles: [ROLES.member], member: m2 };
const requester: Principal = { oid: 'd', name: 'RA', roles: [ROLES.requester] };
const viewer: Principal = { oid: 'e', name: 'V', roles: [ROLES.viewer] };
const task: Pick<Task, 'assignee' | 'dl'> = { assignee: m1, dl: { box: { status: 'In process', assignee: m2 } } };

describe('server-side access control', () => {
  it('denies unauthenticated callers everything', () => {
    for (const a of Object.keys(MATRIX) as (keyof typeof MATRIX)[]) expect(authorize(null, a).allow).toBe(false);
  });
  it('only the admin role has workbook access and admin functions', () => {
    for (const a of ['workbook.direct', 'workbook.import', 'cmc.confirm', 'review.resolve', 'task.assign', 'task.archive', 'sync.retry', 'audit.read', 'settings.admin'] as const) {
      expect(authorize(admin, a).allow).toBe(true);
      for (const p of [member1, requester, viewer]) expect(authorize(p, a).allow).toBe(false);
    }
  });
  it('nobody can purge records through the API', () => {
    expect(authorize(admin, 'task.purge').allow).toBe(false);
  });
  it('requesters submit requests but cannot read the task list', () => {
    expect(authorize(requester, 'request.submit').allow).toBe(true);
    expect(authorize(requester, 'task.read').allow).toBe(false);
    expect(authorize(viewer, 'task.read').allow).toBe(true);
    expect(authorize(viewer, 'task.update').allow).toBe(false);
  });
  it('members edit their own tasks and assigned deliverables only', () => {
    expect(authorizeFieldWrite(member1, task, 'status', 'In Process').allow).toBe(true);
    expect(authorizeFieldWrite(member2, task, 'status', 'In Process').allow).toBe(false);
    expect(authorizeFieldWrite(member2, task, 'dl.box', { status: 'Completed', assignee: m2 }).allow).toBe(true);
    // ...but cannot reassign it
    expect(authorizeFieldWrite(member2, task, 'dl.box', { status: 'Completed', assignee: m1 }).allow).toBe(false);
    expect(authorizeFieldWrite(member2, task, 'dl.spc', { status: 'Completed' }).allow).toBe(false);
  });
  it('admin-only fields are enforced even on a member\'s own task', () => {
    for (const f of ['assignee', 'm.cmcReceived', 'archived', 'appId', 'version']) expect(authorizeFieldWrite(member1, task, f, 'x').allow).toBe(false);
    expect(authorizeFieldWrite(admin, task, 'm.cmcReceived', '2026-12-01').allow).toBe(true);
  });
  it('the supervisor name alone grants nothing without the admin role', () => {
    const impostor: Principal = { oid: 'f', name: 'X', roles: [ROLES.member], member: SUPERVISOR };
    expect(authorizeFieldWrite(impostor, { assignee: m1 }, 'status', 'Done').allow).toBe(false);
  });
  it('a patch is denied as a whole if any field is denied', () => {
    expect(authorizePatch(member1, task, { status: 'In Process', notes: 'x' }).allow).toBe(true);
    expect(authorizePatch(member1, task, { status: 'In Process', assignee: m2 }).allow).toBe(false);
    expect(authorizePatch(member1, task, {}).allow).toBe(false);
  });
  it('unmapped identities with the member role cannot write', () => {
    expect(authorizeFieldWrite({ oid: 'g', name: 'G', roles: [ROLES.member] }, task, 'status', 'x').allow).toBe(false);
  });
});
