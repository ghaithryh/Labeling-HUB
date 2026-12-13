# Labeling Hub

**hikma.** | Labeling Hub — *Regulatory Affairs · Labeling*

A labeling workflow app that replaces the shared Excel plan. It runs entirely in the browser and works on a laptop (1280–1920 px) and on a phone. It also works offline once loaded.

- **No server, no login, no analytics, no external requests.** The `.xlsx` is read inside the browser (SheetJS). Data is stored only in that browser's IndexedDB. Nothing is uploaded.
- Picking your name is for **convenience, not security**: anyone using the browser can switch.
- This repository holds **only synthetic data** (`fixtures/sample-plan.xlsx`, with made-up products and RA contacts). The real plan must never be committed: `.gitignore` blocks `*.xlsx` (except the fixture) and exported `.json` files.

---

## Using it

### Load the real plan, on a laptop
1. In Excel Web, open the labeling plan and choose **File → Save as → Download a copy**.
2. Open Labeling Hub, pick your name, then click **Import plan (.xlsx)**. You can also drag the file onto the page.
3. The app reads the sheet **"Branded - Plan of 2026-H2"**. If the sheet is renamed, it asks which sheet to use.
4. Open **Data → Import report** to see what was fixed automatically (for example "Kuwit → Kuwait ×1"). Work through **Needs your review** with Accept, Keep original, Edit or Accept all.

### Load the real plan, on a phone
1. Download a copy of the workbook to the phone (Excel / OneDrive app → Share → Save to Files), or save it from a Teams/Outlook attachment.
2. Open the Labeling Hub link in Safari or Chrome. Optionally add it to the home screen (Share → Add to Home Screen).
3. Pick your name, tap **Import plan (.xlsx)** and choose the file in Files.

### Sharing changes (Phase 1 has no server)
- **Members:** go to Data → **Export my updates**. This makes a small `.json` file with only your changes since your last export. Send it to the supervisor.
- **Supervisor:** go to Data → **Merge team updates**, pick one or more files, review the diff preview ("Ghaith: 12 changes on 7 tasks", conflicts highlighted), then apply. Newest change wins. Then **Export full plan (.xlsx)** and share it.
- **Everyone:** import the master `.xlsx` to refresh. Your notes and history on this device are kept.
- On phones, exports open the native share sheet (Teams, Outlook, Files…).

The exported workbook keeps the **same sheet name and columns A–AL with the same headers**. It writes real Excel dates (dd/mm/yyyy) and the team's status colours, and adds column **AM "App ID"** so re-imports match tasks reliably. Values the importer could not understand are written back unchanged.

### Keyboard (desktop)
`Ctrl/⌘ K` command palette · `?` cheat-sheet · `Ctrl/⌘ Z` undo · `G` then `D/T/B/C/P/H/I/S` to switch views · `N` new task (supervisor) · `←/→` previous/next task · `Esc` close.

---

## Development

```bash
npm ci
npm run dev            # http://localhost:5173
npm test               # Vitest: domain logic, importer, Excel round trip, merge
npm run build          # type-check + production build into dist/
npm run build:single   # one self-contained file: dist-single/labeling-hub.html
npm run sample         # regenerate fixtures/sample-plan.xlsx (synthetic, deterministic)
npm run icons          # render public/favicon.svg into the PWA PNG icons
# Browser checks (need Playwright's Chromium and a running preview):
npx vite preview --port 4173 &
npm run e2e            # acceptance flows: Today, undo, permissions, per-user views, round trip, merge
npm run screenshots    # docs/screenshots at 1920×1080, 1366×768, 390×844, light + dark
```

Stack: Vite, React 18, TypeScript (strict), Tailwind CSS, Radix primitives (shadcn-style), lucide-react, Zustand persisted to IndexedDB, SheetJS, Recharts, dnd-kit, date-fns, cmdk, framer-motion, Vitest. Inter is bundled locally.

```
src/
  app/          shell, routing (URL hashes such as #board, #task-<appId>), theme
  components/   UI primitives and shared components
  features/     my-day, tasks, product, board, calendar, team, dashboard, data, onboarding, settings
  domain/       types, stage, overdue, metrics, permissions, dates (pure functions, unit-tested)
  data/         import (parse, clean, aliases, dateSwap), export, merge
  store/        Zustand store + IndexedDB persistence
  theme/        tokens.css (all colours as CSS variables) + Tailwind preset
```

Colours live in `src/theme/tokens.css`: Hikma coral `#FF5C57` with a 50–900 scale, navy `#1F2A44`, and the team's Excel status colours toned for WCAG AA.

### Note on SheetJS
The spec asks for SheetJS from its official CDN tarball (`cdn.sheetjs.com`). That host was blocked in the build environment, so the npm package `xlsx@0.18.5` is used instead (plus `xlsx-js-style` for the coloured export). The npm release has known advisories (prototype pollution and ReDoS when parsing **untrusted** files). Here it only parses the team's own workbook, locally. To switch back, run `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` where that host is reachable.

---

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` tests and builds on every push and pull request. It deploys to Pages on pushes to `main`, using the base path `/<repo-name>/`.

One-time setup: **repo Settings → Pages → Build and deployment → Source: GitHub Actions**. Free GitHub Pages needs a **public** repository. That is acceptable only because this repository contains no company data. Keep it that way.

The site is a PWA (manifest, icons, offline app shell via a service worker). If Pages is not an option, share `dist-single/labeling-hub.html`: it is a single file that opens straight from disk, or from Teams or SharePoint.
