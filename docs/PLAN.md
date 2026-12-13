# Labeling Hub — build plan

## Data model
- `Task` (see `src/domain/types.ts`): one row of the plan. Milestones are `Step = { date?, tag? }`
  so a cell can hold a date **or** a tag (`NA`, `Unified`, `DL`, `On hold`).
- `raw` keeps any value the importer could not understand; it is exported unchanged.
- `appId` = hash(original row + product + countries + type); exported in column AM.
- `history` (who/when/field/from/to) and `thread` (notes) per task; `cycles[]` for review rounds.
- Derived values (stage, pending-with, overdue, waiting, turnaround) are pure functions in
  `src/domain/` and never stored.

## Screens
Welcome / user picker → My Day · My Tasks · Board · Calendar · Team Plan · Dashboard (supervisor)
or My Stats (members) · Data center · Settings, plus the Product page (right panel on laptop,
drawer on tablet, full screen on phone) and a printable Weekly report.

## Layouts
- ≥1024px: left sidebar, top bar, master–detail (list + product panel), dense tables.
- 640–1023px: collapsible icon sidebar, product page as a slide-over drawer.
- <640px: bottom tab bar, cards, full-screen product page, bottom sheets.

## Persistence & privacy
Zustand store persisted to IndexedDB (`idb-keyval`). The .xlsx is parsed in the browser with
SheetJS; nothing is uploaded. The repo ships only a synthetic workbook (`fixtures/sample-plan.xlsx`).

## Deployment
GitHub Actions builds with `BASE_PATH=/<repo>/` and deploys to GitHub Pages (PWA with offline
app shell). `npm run build:single` produces `dist-single/labeling-hub.html`, a self-contained
fallback that works from `file://`.
