// POST /api/requests — new labeling requests from the in-app form or from Power Automate
// (Microsoft Forms). Validates against controlled lists, runs duplicate detection and stores the
// request for supervisor triage. It never creates, merges or overwrites a task on its own.
// (NOT CONNECTED — see backend/README.md)
import { app } from '@azure/functions';
import { authorize } from '../authz';
import { config } from '../config';
import { createListItem, listTasks } from '../graph';
import { fail, handler, ok } from '../http';
import { findDuplicates, normalizeProduct } from '@/domain/duplicates';
import { validateRequest, type RequestInput } from '@/sync/intake';
import { emptyDocs, type Task } from '@/domain/types';

app.http('requests-submit', {
  route: 'requests',
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: handler(async (req, p) => {
    const d = authorize(p, 'request.submit');
    if (!d.allow) return fail(403, d.reason);
    const input = (await req.json()) as RequestInput;
    const v = validateRequest(input);
    if (!v.ok) return fail(400, 'invalid request', { problems: v.problems });

    const tasks = (await listTasks()).map(
      (i) =>
        ({
          appId: String(i.fields.AppId),
          productName: String(i.fields.Title ?? ''),
          countries: (i.fields.Countries as string[]) ?? [],
          submissionType: String(i.fields.SubmissionType ?? ''),
          assignee: i.fields.LabelingPersonName,
          docs: emptyDocs(),
        }) as unknown as Task,
    );
    const dupes = findDuplicates(v.value, tasks);
    const { data } = await createListItem(config().requestsListId, {
      Title: v.value.productName,
      ProductKey: normalizeProduct(v.value.productName),
      Countries: v.value.countries,
      SubmissionType: v.value.submissionType,
      Deadline: v.value.deadline ?? null,
      Notes: v.value.notes ?? null,
      RequestedDocsJson: JSON.stringify(v.value.docs),
      SubmittedByOid: p.oid,
      SubmittedByName: p.name,
      Source: input.source === 'forms' ? 'Forms' : 'App',
      TriageStatus: dupes.some((x) => x.level === 'duplicate') ? 'Possible duplicate' : 'New',
      DuplicateOf: dupes.map((x) => x.task.appId).join(', ') || null,
    });
    return ok({ requestId: data.id, duplicates: dupes.map((x) => ({ appId: x.task.appId, level: x.level, reason: x.reason })) }, 201);
  }),
});
