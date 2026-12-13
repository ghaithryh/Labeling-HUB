// Two-way sync between the SharePoint list (system of record) and the master Excel workbook
// (Jumana's admin view). Runs every 5 minutes. (NOT CONNECTED — see backend/README.md)
//
// List → Excel: for each record whose Version is newer than the last version written, locate
//   its row by App ID (never by position; duplicates refuse), write only the changed app-owned
//   cells as contiguous single-row ranges, and set deliverable fills to the canonical colours.
// Excel → List: Graph cannot report *which* cell changed or that a fill changed. We read the
//   explicit "Deliverable status (Labeling Hub)" column plus the App ID column, diff against the
//   last snapshot, and apply differences to the list as Source=Excel (attributed to the workbook
//   owner, the only person with workbook access). Fills alone are never trusted as input.
import { app, type InvocationContext, type Timer } from '@azure/functions';
import { APP_ID_HEADER, COLUMNS, DELIVERABLE_STATUS_HEADER, colLetter } from '@/data/columns';
import { parseDeliverableStatusText } from '@/domain/deliverables';
import { DOC_KEYS, MEMBERS, type DeliverableStatus, type DocKey } from '@/domain/types';
import { buildRowWrites, changedRows, deliverableFillWrites, rowOfAppId } from '@/sync/excelPatch';
import { config } from '../config';
import { createListItem, listTasks, patchTaskFields, readColumn, readHeaderRow, withWorkbookSession, writeFill, writeRange } from '../graph';
import { loadState, saveState } from '../state';

const pascal = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);

/** Workbook column field → SharePoint list field. Only these app-owned columns are ever written. */
const LIST_FIELD: Record<string, string> = {
  productName: 'Title',
  countries: 'Countries',
  submissionType: 'SubmissionType',
  raDivision: 'RADivision',
  status: 'Status',
  requestDate: 'RequestDate',
  deadline: 'Deadline',
  completionDate: 'CompletionDate',
  'm.cmcReceived': 'CmcReceived',
  ...Object.fromEntries(DOC_KEYS.map((k) => [`docs.${k}`, `${pascal(k)}Qty`])),
};

function cellValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
  return v ?? '';
}

app.timer('excel-sync', {
  schedule: '0 */5 * * * *',
  handler: async (_t: Timer, ctx: InvocationContext) => {
    const c = config();
    const state = await loadState();
    const items = await listTasks();
    await withWorkbookSession(async (session) => {
      // Locate columns by header text, never by assumed position. Any mismatch pauses the sync.
      const headers = (await readHeaderRow(session, c.workbookSheet)).map((h) => String(h ?? '').trim());
      const idIdx = headers.indexOf(APP_ID_HEADER);
      const stIdx = headers.indexOf(DELIVERABLE_STATUS_HEADER);
      const mismatch = COLUMNS.find((col, i) => headers[i] !== col.header.trim());
      if (idIdx < 0 || stIdx < 0 || mismatch) {
        ctx.error(`Workbook layout changed (${mismatch ? `column ${mismatch.col}` : 'App ID / status column missing'}) — sync paused, nothing written.`);
        return;
      }
      const ids = (await readColumn(session, c.workbookSheet, colLetter(idIdx))).slice(1);
      const statusText = (await readColumn(session, c.workbookSheet, colLetter(stIdx))).slice(1);

      // ---- Excel → List (status column only) ----
      const snapshot = new Map(ids.map((id, i) => [String(id ?? '').trim(), String(statusText[i] ?? '')]));
      for (const appId of changedRows(new Map(Object.entries(state.excelSnapshot)), snapshot)) {
        const item = items.find((i) => i.fields.AppId === appId);
        if (!item || !appId) continue;
        const { dl, problems } = parseDeliverableStatusText(snapshot.get(appId) ?? '', MEMBERS);
        if (problems.length) {
          ctx.warn(`Row ${appId}: unreadable status text — queued for supervisor review`);
          continue;
        }
        const fields: Record<string, unknown> = {};
        for (const k of DOC_KEYS) fields[`${pascal(k)}Status`] = dl[k]?.status ?? null;
        fields.DeliverableStatus = snapshot.get(appId) ?? '';
        await patchTaskFields(item.id, item['@odata.etag'], { ...fields, Version: Number(item.fields.Version ?? 0) + 1 });
        await createListItem(c.auditListId, { AppId: appId, Field: 'DeliverableStatus', NewValue: JSON.stringify(fields), ChangedAt: new Date().toISOString(), Source: 'Excel' });
      }

      // ---- List → Excel (changed records only) ----
      for (const item of items) {
        const appId = String(item.fields.AppId);
        const version = Number(item.fields.Version ?? 0);
        if ((state.writtenVersion[appId] ?? -1) >= version) continue;
        const row = rowOfAppId(ids, appId);
        if (row == null) {
          ctx.warn(`App ID ${appId} not found exactly once in the workbook — not written (needs supervisor review).`);
          continue;
        }
        const changes = new Map<number, unknown>();
        const want = (i: number, v: unknown) => {
          if ((state.lastWritten[appId]?.[i] ?? '') !== v) changes.set(i, v);
        };
        COLUMNS.forEach((col, i) => {
          const lf = LIST_FIELD[col.field];
          if (lf && lf in item.fields) want(i, cellValue(item.fields[lf]));
        });
        if ('DeliverableStatus' in item.fields) want(stIdx, cellValue(item.fields.DeliverableStatus));
        for (const w of buildRowWrites(c.workbookSheet, row, changes)) await writeRange(session, c.workbookSheet, w.address.split('!')[1], w.values);
        const before = state.lastStatuses[appId] ?? {};
        const after = statusesOf(item.fields);
        for (const f of deliverableFillWrites(c.workbookSheet, row, before, after)) await writeFill(session, c.workbookSheet, f.address.split('!')[1], f.color);
        state.writtenVersion[appId] = version;
        state.lastStatuses[appId] = after;
        state.lastWritten[appId] = { ...state.lastWritten[appId], ...Object.fromEntries(changes) };
      }
      state.excelSnapshot = Object.fromEntries(snapshot);
    });
    await saveState(state);
  },
});

function statusesOf(fields: Record<string, unknown>): Partial<Record<DocKey, DeliverableStatus>> {
  const out: Partial<Record<DocKey, DeliverableStatus>> = {};
  for (const [k, v] of Object.entries(fields)) {
    const m = /^(.+)Status$/.exec(k);
    if (m && k !== 'Status' && typeof v === 'string') out[(m[1].charAt(0).toLowerCase() + m[1].slice(1)) as DocKey] = v as DeliverableStatus;
  }
  return out;
}
