# Labeling Hub API — backend scaffold (NOT CONNECTED)

> **Status: scaffold only.** This code is not deployed, is not connected to any Microsoft 365
> tenant, and is not part of the GitHub Pages build. The public site at GitHub Pages remains a
> local-only app (data stays in each browser). Nothing here works until IT completes the steps in
> [`docs/M365-INTEGRATION.md`](../docs/M365-INTEGRATION.md#it-setup-step-by-step).

Why it exists: GitHub Pages is static hosting. It cannot hold secrets, validate identities or
enforce permissions. Shared data, Microsoft 365 access and role-based permissions must be enforced
**here**, on a server, from a validated Entra ID token.

| File | Purpose |
|---|---|
| `src/auth.ts` | Validates Entra ID access tokens (signature, issuer, audience, tenant, expiry) with `jose`. |
| `src/authz.ts` | Server-side permissions matrix and field-level rules (unit-tested in `tests/authz.test.ts`). |
| `src/graph.ts` | Microsoft Graph via the Function App's **managed identity** (no client secret). `Sites.Selected` only. |
| `src/functions/tasks.ts` | `GET /api/tasks`, `PATCH /api/tasks/{appId}` with version + eTag concurrency and audit rows. |
| `src/functions/requests.ts` | `POST /api/requests` — form / Microsoft Forms intake, controlled lists, duplicate check, triage queue. |
| `src/functions/excelSync.ts` | Timer: SharePoint list ⇄ Excel workbook, by App ID, changed cells only. |
| `src/state.ts` | Sync bookkeeping in a private blob (managed identity). |
| `local.settings.sample.json` | Setting **names** only. Real values live in Function App settings / Key Vault. |

Shared logic is imported from the app (`../src`): duplicate detection, deliverable status text,
safe Excel writes, merge/queue rules and the list schema, so the browser and server agree.

```bash
cd backend
npm ci
npm run typecheck   # runs in CI
npm run build       # esbuild bundle → dist/index.js (for deployment by IT)
```

Never commit `local.settings.json`, tokens, tenant IDs, site URLs or workbook links.
