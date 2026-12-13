// Microsoft Graph client for the backend (NOT CONNECTED — see backend/README.md).
//
// Auth: the Function App's managed identity (no client secret anywhere). Graph permission:
// Sites.Selected (application), granted *only* on the Labeling site — the app cannot read any
// other SharePoint site or OneDrive.
import { DefaultAzureCredential } from '@azure/identity';
import { config } from './config';

const credential = new DefaultAzureCredential();
const GRAPH = 'https://graph.microsoft.com/v1.0';

export class GraphError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

export async function graph<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ data: T; etag?: string }> {
  const token = await credential.getToken('https://graph.microsoft.com/.default');
  const res = await fetch(`${GRAPH}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token.token}`, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const ra = Number(res.headers.get('Retry-After'));
    throw new GraphError(res.status, `${method} ${path} → ${res.status}`, Number.isFinite(ra) ? ra : undefined);
  }
  const data = res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  return { data, etag: res.headers.get('ETag') ?? undefined };
}

// ---- SharePoint list (system of record) ----

interface ListItem {
  id: string;
  '@odata.etag': string;
  fields: Record<string, unknown>;
}

const items = (listId: string) => `/sites/${config().siteId}/lists/${listId}/items`;

export async function findTaskItem(appId: string): Promise<ListItem | null> {
  const filter = encodeURIComponent(`fields/AppId eq '${appId.replace(/'/g, "''")}'`);
  const { data } = await graph<{ value: ListItem[] }>('GET', `${items(config().tasksListId)}?$expand=fields&$filter=${filter}`, undefined, {
    Prefer: 'HonorNonIndexedQueriesWarningMayFailRandomly',
  });
  if (data.value.length > 1) throw new GraphError(409, `Duplicate AppId ${appId} in the list — needs supervisor review`);
  return data.value[0] ?? null;
}

export async function listTasks(): Promise<ListItem[]> {
  const out: ListItem[] = [];
  let next: string | null = `${items(config().tasksListId)}?$expand=fields&$top=500`;
  while (next) {
    const { data }: { data: { value: ListItem[]; '@odata.nextLink'?: string } } = await graph('GET', next);
    out.push(...data.value);
    next = data['@odata.nextLink']?.replace(GRAPH, '') ?? null;
  }
  return out;
}

/** Update fields with optimistic concurrency: a stale eTag returns 412 and nothing is written. */
export async function patchTaskFields(itemId: string, etag: string, fields: Record<string, unknown>) {
  return graph('PATCH', `${items(config().tasksListId)}/${itemId}/fields`, fields, { 'If-Match': etag });
}

export async function createListItem(listId: string, fields: Record<string, unknown>) {
  return graph<ListItem>('POST', items(listId), { fields });
}

// ---- Excel workbook (Jumana's admin view), written cell-range by cell-range ----

const wb = () => `/drives/${config().workbookDriveId}/items/${config().workbookItemId}/workbook`;

export async function withWorkbookSession<T>(fn: (session: string) => Promise<T>): Promise<T> {
  const { data } = await graph<{ id: string }>('POST', `${wb()}/createSession`, { persistChanges: true });
  try {
    return await fn(data.id);
  } finally {
    await graph('POST', `${wb()}/closeSession`, {}, { 'workbook-session-id': data.id }).catch(() => undefined);
  }
}

export async function readColumn(session: string, sheet: string, column: string): Promise<unknown[]> {
  const addr = encodeURIComponent(`${column}:${column}`);
  const { data } = await graph<{ values: unknown[][] }>('GET', `${wb()}/worksheets/${encodeURIComponent(sheet)}/range(address='${addr}')/usedRange(valuesOnly=true)?$select=values`, undefined, {
    'workbook-session-id': session,
  });
  return data.values.map((r) => r[0]);
}

export async function readHeaderRow(session: string, sheet: string): Promise<unknown[]> {
  const { data } = await graph<{ values: unknown[][] }>('GET', `${wb()}/worksheets/${encodeURIComponent(sheet)}/range(address='A1:BZ1')?$select=values`, undefined, {
    'workbook-session-id': session,
  });
  return data.values[0] ?? [];
}

export async function writeRange(session: string, sheet: string, address: string, values: unknown[][]) {
  return graph('PATCH', `${wb()}/worksheets/${encodeURIComponent(sheet)}/range(address='${encodeURIComponent(address)}')`, { values }, { 'workbook-session-id': session });
}

export async function writeFill(session: string, sheet: string, address: string, color: string | null) {
  const path = `${wb()}/worksheets/${encodeURIComponent(sheet)}/range(address='${encodeURIComponent(address)}')/format/fill`;
  return color ? graph('PATCH', path, { color }, { 'workbook-session-id': session }) : graph('POST', `${path}/clear`, {}, { 'workbook-session-id': session });
}
