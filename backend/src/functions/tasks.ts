// GET /api/tasks           — tasks visible to the caller
// PATCH /api/tasks/{appId} — field-level update with optimistic concurrency + audit
// (NOT CONNECTED — see backend/README.md)
import { app } from '@azure/functions';
import { authorize, authorizePatch } from '../authz';
import { config } from '../config';
import { createListItem, findTaskItem, listTasks, patchTaskFields } from '../graph';
import { fail, handler, ok } from '../http';
import type { Deliverable, DocKey, Member, Task } from '@/domain/types';

/** List fields → the minimal task shape the authorization rules need. */
function authShape(fields: Record<string, unknown>): Pick<Task, 'assignee' | 'dl'> {
  let dl: Partial<Record<DocKey, Deliverable>> | undefined;
  try {
    dl = fields.DeliverablesJson ? (JSON.parse(String(fields.DeliverablesJson)) as Partial<Record<DocKey, Deliverable>>) : undefined;
  } catch {
    dl = undefined;
  }
  return { assignee: (fields.LabelingPersonName as Member | undefined) ?? undefined, dl };
}

app.http('tasks-list', {
  route: 'tasks',
  methods: ['GET'],
  authLevel: 'anonymous', // authentication is the Entra bearer token, validated in handler()
  handler: handler(async (_req, p) => {
    const d = authorize(p, 'task.read');
    if (!d.allow) return fail(403, d.reason);
    const items = await listTasks();
    return ok(items.filter((i) => !i.fields.Archived).map((i) => ({ ...i.fields, _etag: i['@odata.etag'] })));
  }),
});

interface PatchBody {
  /** Version the client's edit was based on (from GET). */
  baseVersion: number;
  /** eTag from GET — sent to SharePoint as If-Match. */
  etag: string;
  /** List field name → new value. */
  changes: Record<string, unknown>;
}

app.http('tasks-patch', {
  route: 'tasks/{appId}',
  methods: ['PATCH'],
  authLevel: 'anonymous',
  handler: handler(async (req, p) => {
    const appId = req.params.appId;
    const body = (await req.json()) as PatchBody;
    if (!body || typeof body.baseVersion !== 'number' || !body.etag || typeof body.changes !== 'object') return fail(400, 'invalid body');
    const item = await findTaskItem(appId);
    if (!item) return fail(404, 'not found');
    if (item.fields.Archived) return fail(409, 'archived', { detail: 'Archived records are read-only until restored by the supervisor.' });
    const d = authorizePatch(p, authShape(item.fields), body.changes);
    if (!d.allow) return fail(403, d.reason);
    const current = Number(item.fields.Version ?? 0);
    if (current !== body.baseVersion) return fail(409, 'conflict', { currentVersion: current, current: item.fields });

    const now = new Date().toISOString();
    await patchTaskFields(item.id, body.etag, { ...body.changes, Version: current + 1, ModifiedAtApp: now, ModifiedByOid: p.oid });
    // Append-only audit trail (one row per field). The list's permissions allow add-only for the app.
    for (const [field, value] of Object.entries(body.changes)) {
      await createListItem(config().auditListId, {
        AppId: appId,
        Field: field,
        OldValue: JSON.stringify(item.fields[field] ?? null),
        NewValue: JSON.stringify(value ?? null),
        ChangedByOid: p.oid,
        ChangedByName: p.name,
        ChangedAt: now,
        Source: 'App',
      });
    }
    return ok({ appId, version: current + 1 });
  }),
});
