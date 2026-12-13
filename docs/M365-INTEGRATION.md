# Labeling Hub × Microsoft 365: architecture, schema and setup

> **Status (2026-12-13): designed, scaffolded and unit-tested. Not connected.**
> No Microsoft 365 tenant, SharePoint site, workbook or app registration has been made available
> to this project. The public GitHub Pages app is still a **local-only** tool: data stays in each
> person's browser (IndexedDB), and nothing is sent anywhere. Nothing in this repository is a live
> Microsoft 365 connection, and nothing claims to be. This document says exactly what IT needs to
> do to switch the integration on.

Contents

1. [What is built today vs. what needs IT](#1-what-is-built-today-vs-what-needs-it)
2. [Options evaluated](#2-options-evaluated)
3. [Recommended architecture](#3-recommended-architecture)
4. [Data model / schema](#4-data-model--schema)
5. [Sync design (IDs, duplicates, conflicts, audit, retry, no overwrites, archive)](#5-sync-design)
6. [Excel and Microsoft Graph: what is and isn't possible](#6-excel-and-microsoft-graph-what-is-and-isnt-possible)
7. [Request intake: Microsoft Forms, Power Apps, in-app form](#7-request-intake)
8. [Workbook clean-up plan](#8-workbook-clean-up-plan)
9. [Permissions matrix](#9-permissions-matrix)
10. [Security model](#10-security-model)
11. [IT setup, step by step](#it-setup-step-by-step)
12. [Go-live checklist](#12-go-live-checklist)

---

## 1. What is built today vs. what needs IT

| Area | In the repository now | Needs IT / the tenant |
|---|---|---|
| Deliverable statuses, colours, status column | ✅ Working in the app; import/export of fills plus the explicit status column | — |
| Duplicate detection | ✅ `src/domain/duplicates.ts`: in-app form warnings; same rules in the API | — |
| Controlled-list validation | ✅ `src/sync/intake.ts`: shared by the form, the API and the Forms flow | Choice values in SharePoint and Forms |
| Three-way merge, conflict detection | ✅ `src/sync/merge.ts` (tested) | — |
| Retry/backoff outbox | ✅ `src/sync/queue.ts` (tested: 429 / 5xx / Retry-After / 409 / 412) | — |
| Safe Excel range writes | ✅ `src/sync/excelPatch.ts`: row found by App ID, changed cells only, contiguous ranges | Workbook in SharePoint |
| SharePoint list schema | ✅ `src/sync/listSchema.ts` (`LIST_COLUMNS`, `AUDIT_COLUMNS`) | Create the lists |
| Server-side authorization | ✅ `backend/src/authz.ts` (tested in `tests/authz.test.ts`) | App roles plus group assignment |
| Entra token validation | ✅ `backend/src/auth.ts` (type-checked) | App registrations |
| API endpoints, Excel sync timer | ✅ `backend/src/functions/*` (type-checked, **never run against Graph**) | Function App, managed identity, `Sites.Selected` grant |
| Sign-in in the web app (MSAL) | ❌ Not added: it would be meaningless on the public site | Added when the app moves to the secure host |
| Hosting behind sign-in | ❌ | Azure Static Web Apps (or SharePoint/Teams) with Entra auth |

---

## 2. Options evaluated

| Option | Strengths | Weaknesses | Verdict |
|---|---|---|---|
| **Excel workbook via Graph Excel API** as the database | Jumana keeps her workbook; formulas and formatting stay | No row ids; positional addressing; ~one writer at a time; no per-cell change events; fills not evented; throttling; easy to corrupt with sorting or inserted rows | ❌ Not as the system of record. ✅ As a synced admin view. |
| **SharePoint List** as the database | Real item ids, versioning, column validation, choice lists, item-level eTags (optimistic concurrency), per-item version history, Power Automate triggers, indexed queries, M365 permissions, retention/eDiscovery | 5,000-item view threshold (fine with indexed columns); 12 lookup columns per view | ✅ **System of record** |
| **Power Automate only** (Forms → Excel) | No code; quick | Concurrency races on Excel tables; hard to test; no duplicate logic beyond simple filters; brittle when the sheet changes; runs as the flow owner | ✅ For **intake only** (Forms → API), not for sync |
| **Central data layer** (Azure SQL / Dataverse) behind an API | Strongest querying, transactions, reporting | Extra licences/cost (Dataverse needs Power Apps premium); more to operate; Jumana's Excel must still be synced | ⏸ Only if volumes grow well beyond the list's comfort zone |
| **Power Apps** front end on the list | Native M365 sign-in, quick forms | Second UI to maintain; weaker for the dashboards and Kanban already built | ✅ Optional for intake (see §7) |

---

## 3. Recommended architecture

```
 Requesters (RA) ── Microsoft Forms ──► Power Automate ──► POST /api/requests ─┐
                                                                               │
 Labeling team ── Labeling Hub web app (Azure Static Web Apps, Entra sign-in) ─┤ access token (MSAL, PKCE)
                                                                               ▼
                                         Azure Functions API (backend/)
                                         • validates the Entra token (auth.ts)
                                         • enforces roles and field rules (authz.ts)
                                         • duplicates, validation, version checks
                                         • managed identity → Graph (Sites.Selected)
                                                   │
                     ┌─────────────────────────────┼─────────────────────────────┐
                     ▼                             ▼                             ▼
         SharePoint List "Labeling Tasks"   List "Labeling Audit"     List "Labeling Requests"
           (system of record)                (append-only)              (triage queue)
                     │
                     │ excel-sync timer (every 5 min), by App ID, changed cells only
                     ▼
         Master workbook (Jumana only)  ◄── Jumana edits the status column / cells directly
```

* **System of record:** the SharePoint list (one item per task, permanent `AppId`).
* **Excel:** Jumana's admin view, kept in sync both ways (§5, §6). Only Jumana and the API's
  managed identity can open it.
* **The browser never talks to Graph and never holds a Graph token.** It holds only a token for
  the Labeling Hub API, so every permission is enforced on the server.
* **Hosting:** Azure Static Web Apps (Standard) with Entra ID authentication, so the site itself
  needs sign-in. GitHub Pages stays as a public demo with synthetic data only.

---

## 4. Data model / schema

### 4.1 List "Labeling Tasks" (`LIST_COLUMNS`, `src/sync/listSchema.ts`)

| Column | Type | Notes |
|---|---|---|
| `AppId` | Text, **required, unique, indexed** | Permanent id (`t` + 11-char hash). Never reused. The key for every sync. |
| `Title` | Text, required | Product name |
| `ProductKey` | Text, indexed | Normalised product name (duplicate detection) |
| `Countries` | Choice (multi), required | Controlled list (`KNOWN_COUNTRIES`) |
| `SubmissionType` | Choice, required | Controlled list (`SUBMISSION_TYPES`) |
| `RADivision` | Choice | `RA_DIVISIONS` |
| `RAPerson` | Person | Requester (Entra user) |
| `LabelingPerson` | Person, indexed | Assignee |
| `LabelingPersonName` | Text | Team name, maintained by the API (authorization) |
| `Status` | Choice, required | Workbook status list |
| `RequestDate`, `Deadline` (indexed), `CompletionDate` | Date | Date only |
| `CmcReceived` | Date | **Empty until received; never inferred.** Its presence makes the task *active*. |
| `Milestones` | Multi-line text | JSON of workflow steps |
| `SpcQty` … `TfQty` | Number | Deliverable quantities (7 types) |
| `SpcStatus` … `TfStatus` | Choice | Per-deliverable status (§4.4) |
| `DeliverableStatus` | Multi-line text | Same machine-readable text as the workbook status column |
| `DeliverablesJson` | Multi-line text | Full per-deliverable records (assignee, dates, comment, last modified) |
| `Archived` | Yes/No | Controlled archive (§5.7) |
| `SourceRow` | Number | Original workbook row (provenance only) |
| `Version` | Number, required | Incremented on every write; used with the SharePoint eTag |
| `ModifiedAtApp`, `ModifiedByOid` | Date/time, Text | Last app write, from the validated token |

### 4.2 List "Labeling Audit" (`AUDIT_COLUMNS`), append-only

`AppId` (indexed) · `Field` · `OldValue` (JSON) · `NewValue` (JSON) · `ChangedBy` (Person) /
`ChangedByOid` · `ChangedAt` (UTC, server time) · `Source` (App / Excel / Forms / Import / Admin).
List permissions: the API identity can **add** items; nobody can edit or delete items (break
inheritance; owners only for retention).

### 4.3 List "Labeling Requests" (triage queue)

`Title`, `ProductKey`, `Countries`, `SubmissionType`, `Deadline`, `Notes`, `RequestedDocsJson`,
`SubmittedByOid`, `SubmittedByName`, `Source` (Forms/App), `TriageStatus`
(New / Possible duplicate / Accepted → AppId / Rejected), `DuplicateOf`, `CreatedTaskAppId`.

### 4.4 Deliverable status ↔ colour mapping

| Status | Workbook fill | App chip | Counts as |
|---|---|---|---|
| Not started | none / white | grey, circle icon | to do |
| **In process** | **purple `#7030A0`** | violet, pen icon | working |
| **Mock-up cycle** | **yellow `#FFFF00`** | yellow, images icon | working (shown separately) |
| In review | pink `#FA43CF` | pink, eye icon | working |
| On hold | orange `#FFC000` | orange, pause icon | paused |
| Dropped | orange `#FFC000` (told apart by the status column) | orange, ban icon | excluded from progress |
| Completed | green `#92D050` | green, check icon | done |
| Already fulfilled | blue `#00B0F0` | blue, badge icon | done |

Purple and yellow come from the brief. The others follow the workbook legend conventions in
the spec and **must be confirmed by Jumana** against the real legend: the importer flags every
colour it is unsure of (§8). Every chip carries an icon and text, never colour alone.

---

## 5. Sync design

### 5.1 Permanent IDs
Every record carries `AppId`, generated once at first import (a hash of the original row, the product,
the countries and the type; see `src/data/appId.ts`) and written to the workbook's **App ID** column. Sync always addresses
rows by `AppId`, never by row number. If an `AppId` appears **0 or 2+ times** in the workbook,
that row is **not written** and is queued for supervisor review (`rowOfAppId`).

### 5.2 Duplicates
`findDuplicates` (shared): the same normalised product, the same submission type and a shared
country count as **duplicate**. The same product with an overlapping country, or the same
product and type in other countries, counts as **possible**. The in-app form warns and needs an
explicit "create anyway". The API stores the request with `TriageStatus = Possible duplicate`.
**Nothing is merged or deleted automatically.**

### 5.3 Concurrency and conflicts
* Every write carries `baseVersion` plus the SharePoint `eTag` (`If-Match`). A stale write gets
  `412` and returns `409 conflict` with the current record.
* Client-side, `threeWayMerge(base, local, remote)` auto-merges edits to **different** fields.
  Edits to the same field are a conflict, shown to the user side by side. The default policy is
  `manual`; `newest-wins` is available only for low-risk fields.

### 5.4 Timestamps and attribution
Server time (UTC) and the Entra object id come from the validated token, never from the
browser. App-level history entries (`{by, at, field, from, to}`) are kept as today.

### 5.5 Retry
Outbox (`src/sync/queue.ts`): exponential backoff 2 s → 15 min, `Retry-After` honoured, at most
8 attempts. `409` and `412` park the change as **conflict**, and other 4xx errors mark it
**failed** (needs attention). The sync status chip summarises it as synced / syncing / retrying /
needs attention.

### 5.6 No overwrites
* Only app-owned columns are ever written (a fixed column map in `excelSync.ts`).
* Only cells whose value **changed since the last write** are sent, grouped into contiguous
  single-row ranges. Unchanged neighbours are never part of a request (`buildRowWrites`).
* Before every run the header row is checked. If Jumana inserted, renamed or moved a column,
  sync **pauses and writes nothing** until the mapping is confirmed.
* Formulas, comments, other sheets and other columns are never touched.

### 5.7 Archive and delete
`Archived = Yes` hides a record everywhere and makes it read-only. Restore is Admin-only.
**Permanent deletion is not available through the API**: it is a manual SharePoint action by a
site owner, and the list's version history and recycle bin keep it recoverable for 93 days.

---

## 6. Excel and Microsoft Graph: what is and isn't possible

| Need | Graph capability | Our approach |
|---|---|---|
| Know *which cell* Jumana changed | ❌ Change notifications (webhooks) are per **drive item** (the whole file), not per cell, and they are not available for Excel ranges | Poll every 5 min. Read the App ID column and the **status column**, then diff against the last snapshot |
| Detect a **fill colour** change | ❌ Formatting changes are not evented and do not change values | Colour is **output only**. The explicit `Deliverable status (Labeling Hub)` column is the input. A changed fill without a changed status is ignored, and reported in the import colour report |
| Write a fill | ✅ `PATCH …/range(address='N12')/format/fill {color}`, one range at a time | `deliverableFillWrites` |
| Conditional formatting | ⚠️ Readable and writable through the API, but rules are workbook-wide and fragile | Optional: Jumana can add CF rules that colour cells **from** the status column; we never depend on CF for input. The importer lists CF ranges that touch the deliverable columns |
| Concurrent edits | ⚠️ Graph uses workbook **sessions**; while Jumana has the file open in desktop Excel, co-authoring merges changes, but conflicts are possible | Persistent session per run, small writes, and retry on `409/423/429/503` |
| Throttling | ⚠️ ~ per-app and per-tenant limits; `429` plus `Retry-After` | Queue backoff |
| Large reads | ⚠️ Range reads above ~5 MB fail | Read single columns (`usedRange(valuesOnly=true)`) |

**Why an explicit status column:** colour is not reliable machine data (theme colours, tints,
conditional formatting, copy-paste of formats). The column `Deliverable status (Labeling Hub)`
holds text such as `SPC: In process · Majd · started 2026-12-10 | Box/label: Mock-up cycle`.
Jumana can edit it directly, the app parses it, and the fills are re-applied from it.

---

## 7. Request intake

### 7.1 Microsoft Forms (recommended for requesters)
Create a form "Labeling request" (Forms for work/school, *Only people in my organisation can
respond*, *Record name*). Questions, all from **controlled lists**:

| # | Question | Type | Values |
|---|---|---|---|
| 1 | Product name (incl. strength and dosage form) | Text, required | free text, 3–200 chars |
| 2 | Countries | Choice, **multiple**, required | `KNOWN_COUNTRIES` (exact spellings) |
| 3 | Type of submission | Choice, required | `SUBMISSION_TYPES` |
| 4 | RA division | Choice | `RA_DIVISIONS` |
| 5 | Requested deadline | Date | — |
| 6–12 | Quantities: SPC, PIL, aPIL, Designed PIL, Box/label, JL, TF | Number (0–999) | — |
| 13 | Notes | Long text | ≤ 2,000 chars |

Power Automate flow "Labeling request → API":
1. Trigger: *When a new response is submitted*. Then *Get response details*.
2. *HTTP* (or a custom connector) `POST https://<api>/api/requests` with JSON
   `{productName, countries, submissionType, raDivision, deadline, docs:{spc,…}, notes, source:"forms"}`.
   Authenticate with **Entra ID OAuth** using a custom connector whose identity has the
   `Labeling.Requester` role; never store a secret in the flow.
3. On `400`, email the respondent the `problems` list. On `201` with duplicates, email Jumana.

The API re-validates everything (`validateRequest`) and runs duplicate detection. It **never
creates a task directly**: Jumana accepts each request in the triage queue.

### 7.2 Power Apps (optional)
A canvas app on the Requests list gives requesters live duplicate hints while typing, which
Forms cannot do. Worth it if many duplicate requests arrive. It uses the same API, so the same rules apply.

### 7.3 In-app form (built)
The Labeling Hub "New task" dialog now warns about duplicates, needs an explicit confirmation
for a likely duplicate, and captures deliverable quantities. Once the backend is live it will
post to the same `/api/requests`.

---

## 8. Workbook clean-up plan

1. **Back up first.** Copy the workbook to `…/Archive/Labeling plan – original – YYYY-MM-DD.xlsx`
   (read-only). It is never edited again.
2. Import the working copy in Labeling Hub (locally, in the browser). Review:
   * **Data Center → Review queue**: CMC ambiguities (later steps without a CMC date, or *In
     process* with no CMC date), unknown statuses or divisions, date swaps, duplicates.
   * **Data Center → Deliverable colours**: exact, approximate and unknown fills; coloured cells
     with no quantity; quantities without colour; CF ranges. Download the CSV for Jumana.
3. Jumana decides each flagged item. **No ambiguous record is deleted, merged or overwritten
   without her approval**: the app only proposes.
4. Export the cleaned plan (adds the **App ID** and **Deliverable status** columns, with canonical fills).
5. Upload it to the SharePoint library as the new master; bulk-load the list from it
   (one-time import job, Admin only).
6. Turn on the excel-sync timer.

---

## 9. Permissions matrix

Roles are **Entra ID app roles** on the API registration, assigned to security groups. They are
enforced in `backend/src/authz.ts`; the front end only mirrors them to hide buttons.

| Capability | Admin (Jumana) | Member (labeling team) | Requester (RA) | Viewer |
|---|:-:|:-:|:-:|:-:|
| Open the master workbook (SharePoint) | ✅ | ❌ | ❌ | ❌ |
| Import / bulk-load the workbook | ✅ | ❌ | ❌ | ❌ |
| Read all tasks / dashboards | ✅ | ✅ | ❌ | ✅ |
| Create tasks | ✅ | ❌ | ❌ | ❌ |
| Submit requests | ✅ | ✅ | ✅ | ❌ |
| See own requests | ✅ | ✅ | ✅ | ❌ |
| Triage requests (accept / reject / duplicate) | ✅ | ❌ | ❌ | ❌ |
| Edit fields on **own** tasks | ✅ | ✅ | ❌ | ❌ |
| Edit fields on others' tasks | ✅ | ❌ | ❌ | ❌ |
| Update a deliverable assigned to me | ✅ | ✅ | ❌ | ❌ |
| Reassign a deliverable | ✅ | ✅ on own tasks | ❌ | ❌ |
| Assign / reassign tasks | ✅ | ❌ | ❌ | ❌ |
| Confirm **CMC received** / resolve CMC review | ✅ | ❌ | ❌ | ❌ |
| Resolve review items, conflicts | ✅ | ❌ | ❌ | ❌ |
| Archive / restore | ✅ | ❌ | ❌ | ❌ |
| Permanent delete | ❌ (API) · manual site-owner action only | ❌ | ❌ | ❌ |
| Retry failed sync, view audit | ✅ | status only | ❌ | ❌ |

---

## 10. Security model

* **Identity:** Entra ID only (MSAL, authorization code plus PKCE in the browser). No passwords
  in the app.
* **Tokens:** the browser holds a short-lived access token **for the API only**, in memory
  (MSAL cache `sessionStorage`). The API reaches Graph with its **managed identity**: no client
  secrets exist anywhere. If a secret is ever unavoidable, it lives in Key Vault and is
  referenced from app settings.
* **Least privilege:** Graph application permission **`Sites.Selected`**, granted `write` on
  the Labeling site only. No `Sites.ReadWrite.All`, no `Files.ReadWrite.All`.
* **Server-side authorization** on every endpoint (§9). Identity-to-member mapping lives in
  server settings and comes from the token's `oid`, never from the client.
* **Audit:** an append-only audit list, plus SharePoint version history, plus Function App logs
  (Application Insights, no business data in log messages).
* **Network:** CORS restricted to the Static Web App origin; HTTPS only; `Cache-Control:
  no-store` on API responses.
* **No shared operational data in `localStorage`/IndexedDB.** In connected mode the browser
  keeps only a cache; the list is authoritative.
* **Repository hygiene:** CI runs `scripts/check-confidential.mjs` (it blocks spreadsheets,
  tokens, SharePoint/OneDrive/Forms links and keys) and the backend type-check.

---

## IT setup, step by step

> Roles needed: an Entra **Application Administrator** (or Cloud App Admin), a **SharePoint
> Administrator**, and an Azure subscription **Contributor** for one resource group. Budget:
> Static Web Apps Standard (~US$9/month) plus a Functions Consumption/Flex plan (usually within
> the free grant) plus storage (cents).

**A. SharePoint**
1. Create (or choose) a site, e.g. *Labeling*. Library *Plans*: upload the cleaned master
   workbook. Break inheritance on the file: **Jumana: Edit**, nobody else.
2. Create the lists **Labeling Tasks**, **Labeling Audit** and **Labeling Requests** with the
   columns in §4 (exact internal names). Index `AppId`, `ProductKey`, `LabelingPerson` and
   `Deadline`, and enforce unique values on `AppId`.
3. Audit list: break inheritance; remove edit/delete for everyone except site owners.

**B. Entra ID app registrations**
1. **Labeling Hub API**: *Expose an API* → Application ID URI `api://<client-id>`, with scope
   `access_as_user`. **App roles:** `Labeling.Admin`, `Labeling.Member`, `Labeling.Requester`,
   `Labeling.Viewer` (allowed member types: Users/Groups; add Applications for `Labeling.Requester`
   if Power Automate uses an app identity).
2. **Labeling Hub SPA**: platform *Single-page application*, redirect URI
   `https://<swa-host>/`, API permission `api://<api>/access_as_user` (delegated), admin consent.
3. *Enterprise applications → Labeling Hub API → Users and groups*: assign the groups
   `SG-Labeling-Admin` (Jumana), `SG-Labeling-Team`, `SG-RA-Requesters` and
   `SG-Labeling-Viewers` to the matching roles. Set *Assignment required = Yes*.

**C. Azure resources** (one resource group)
1. **Function App** (Node 20, Linux, Flex Consumption), **system-assigned managed identity ON**.
   Deploy `backend/` (`npm ci && npm run build`; zip-deploy `dist/`, `host.json` and `package.json`).
2. App settings: the names in `backend/local.settings.sample.json`. `MEMBER_DIRECTORY` maps
   Entra object ids to the team names used in the plan.
3. Storage: private container `sync-state`. Grant the Function App's identity **Storage Blob
   Data Contributor** on it.
4. **Static Web App** (Standard) for the front end. *Settings → Authentication*: Entra ID only.
   Add a `staticwebapp.config.json` route rule `"/*": { "allowedRoles": ["authenticated"] }`,
   so the site itself needs sign-in. Link the Function App as the backend, or call it by URL
   with CORS = the SWA origin.

**D. Grant Graph `Sites.Selected` to the managed identity** (PowerShell, as an admin)
```powershell
Connect-MgGraph -Scopes "AppRoleAssignment.ReadWrite.All","Application.Read.All"
$graph = Get-MgServicePrincipal -Filter "appId eq '00000003-0000-0000-c000-000000000000'"
$role  = $graph.AppRoles | ? Value -eq "Sites.Selected"
$mi    = Get-MgServicePrincipal -Filter "displayName eq '<function-app-name>'"
New-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $mi.Id -PrincipalId $mi.Id -ResourceId $graph.Id -AppRoleId $role.Id

# then, with SharePoint admin rights, grant write on the one site:
Connect-MgGraph -Scopes "Sites.FullControl.All"
$site = Get-MgSite -SiteId "<tenant>.sharepoint.com:/sites/Labeling"
New-MgSitePermission -SiteId $site.Id -BodyParameter @{ roles=@("write"); grantedToIdentities=@(@{ application=@{ id=$mi.AppId; displayName="Labeling Hub API" } }) }
```

**E. Power Automate** (Forms intake, §7.1): a custom connector to the API with OAuth 2.0
(Entra ID), a connection owned by a service account that holds `Labeling.Requester`.

**F. Front-end switch-over** (a developer task once A–E exist): add MSAL, point the data layer at
`/api/tasks` (the app's store becomes a cache), and show the sync status chip from the outbox.
Deploy to the Static Web App. Keep GitHub Pages as a synthetic demo only, or turn it off.

## 12. Go-live checklist

- [ ] Repository private (or names moved out of the bundle; see `docs/SECURITY-REVIEW.md`)
- [ ] Original workbook archived read-only
- [ ] Clean-up review completed and approved by Jumana
- [ ] Lists created; unique `AppId` enforced; audit list add-only
- [ ] App roles assigned to groups; *Assignment required* on
- [ ] `Sites.Selected` granted on the Labeling site only; no broader Graph permissions
- [ ] Static Web App requires sign-in for every route
- [ ] Excel sync dry run on a **copy** of the workbook; diff reviewed by Jumana
- [ ] Back-out plan: disable the timer function; the workbook remains usable on its own
