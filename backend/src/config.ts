// Backend configuration — read from Function App settings (Key Vault references for anything
// sensitive). Nothing here is committed: see local.settings.sample.json for the names only.
export interface Config {
  tenantId: string;
  /** Application ID URI of the API app registration, e.g. api://<client-id>. */
  apiAudience: string;
  /** SharePoint site id (Graph form: host,siteCollectionId,siteId). */
  siteId: string;
  tasksListId: string;
  auditListId: string;
  requestsListId: string;
  /** Drive item id of the master workbook (only reachable by this app via Sites.Selected). */
  workbookItemId: string;
  workbookDriveId: string;
  workbookSheet: string;
  /** Entra object id → labeling-team member name. Kept in app settings, not in the repo. */
  memberDirectory: Record<string, string>;
  /** Exact browser origin allowed by CORS (the Static Web App URL). */
  allowedOrigin: string;
}

let cached: Config | null = null;

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing app setting ${name}`);
  return v;
}

export function config(): Config {
  cached ??= {
    tenantId: req('ENTRA_TENANT_ID'),
    apiAudience: req('API_AUDIENCE'),
    siteId: req('SP_SITE_ID'),
    tasksListId: req('SP_TASKS_LIST_ID'),
    auditListId: req('SP_AUDIT_LIST_ID'),
    requestsListId: req('SP_REQUESTS_LIST_ID'),
    workbookDriveId: req('WORKBOOK_DRIVE_ID'),
    workbookItemId: req('WORKBOOK_ITEM_ID'),
    workbookSheet: process.env.WORKBOOK_SHEET ?? 'Labeling Plan',
    memberDirectory: JSON.parse(process.env.MEMBER_DIRECTORY ?? '{}') as Record<string, string>,
    allowedOrigin: req('ALLOWED_ORIGIN'),
  };
  return cached;
}
