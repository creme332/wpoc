# Architecture

## Principles
- Local-first: all data in IndexedDB on the device. No accounts, no server, no network calls.
- Zero runtime dependencies. Dev dependencies only: `typescript`, `esbuild`, `eslint` (+ `typescript-eslint`), `@types/node`.
- Pure logic is separate from DOM and storage so it can be unit tested.
- Speed of logging at the gym beats everything else.

## Stack
TypeScript (strict, ES modules) bundled by esbuild into `dist/app.js` and `dist/sw.js`. No UI framework; views build DOM through a small `h()` helper. Static hosting only.

## Modules
**Pure (unit tested, no DOM/IndexedDB):**
| File | Role |
|---|---|
| `src/types.ts` | Data model types, `Stores`, `STORE_NAMES` |
| `src/logic.ts` | Total load, draft pre-fill (`suggestDraft`), set/prescription formatting |
| `src/units.ts` | kg rounding, number and clock formatting |
| `src/pr.ts` | `setMetrics`, `prSummary`, `sessionPrs` (PRs on total system load, working sets only) |
| `src/stats.ts` | `movingAverage`, `volumeKg`, `exerciseSeries` |
| `src/calendar.ts` | `monthGrid`: Monday-first month grid bucketing workouts by local day (history heatmap) |
| `src/validate.ts` | Field-by-field validation of backup records |
| `src/migrate.ts` | `SCHEMA_VERSION`, `migrateStores` (stepwise, non-destructive) |
| `src/backup.ts` | `serializeBackup`, `parseBackup` (size/version/validation) |
| `src/merge.ts` | `mergeStores` (last-writer-wins by `updatedAt`) |
| `src/csv.ts` | `setsCsv`, `bodyweightCsv` (joins bodyweight and total load, formula-safe) |

**Storage and services:**
| File | Role |
|---|---|
| `src/db.ts` | IndexedDB wrapper: reads, atomic `putMany`, `replaceAll`, `readAll`, meta, and **viewer mode** (in-memory reads, writes refused) |
| `src/snapshots.ts` | Rolling snapshots in a separate DB (`workout-snapshots`), viewer file handle |
| `src/importer.ts` | Read + validate a file, snapshot, then merge or replace |
| `src/export.ts` | Backup/CSV delivery (share sheet on touch devices, download otherwise) |
| `src/sessions.ts` | Load an exercise's completed sessions; current bodyweight |
| `src/bodyweight.ts` | Save/delete bodyweight entries |
| `src/viewer.ts` | Open a backup read-only; refresh the remembered file |
| `src/rest.ts` | Rest timer bar; writes rest end only when the timer ran |
| `src/seed.ts` | First-run exercises and routine; `newExercise` |

**UI:** `src/dom.ts` (`h()`, `mount()`, `snack()`), `src/nav.ts` (bottom tabs), `src/chart.ts` (SVG line chart), `src/main.ts` (boot, service-worker update flow), `src/sw.ts`, and `src/views/`: `home` (Train), `workout`, `routines` (+ exercise library), `history` (+ exercise detail), `body`, `settings` (Data).

## Key flows
- **Start workout:** creates a `Workout` and copies each `RoutineExercise` (or a previous workout's exercises) into `WorkoutExercise` rows in one transaction. Bodyweight comes from your latest entry; the app asks for it first if none exists (no silent default).
- **Log a set:** the draft is pre-filled from the last working set in this workout, else the first working set of the previous session, else the prescription. Done writes a `SetRecord`, starts the rest timer if due (not between superset partners) and shows an Undo toast.
- **Undo/delete:** soft delete via `deletedAt`; undo removes it.
- **Finish:** marks the workout completed; the summary compares each exercise with earlier sessions to award PRs (no PRs on the first session of an exercise).
- **Import:** validate whole file, snapshot, then merge (newest `updatedAt` wins, no duplicates) or atomically replace.
- **Viewer mode:** `db.setViewer(stores)` swaps reads to the parsed backup and makes every write throw; nav is limited to History/Body/Data.
- **Updates:** a new service worker waits; the app shows "Update available" and only swaps when you tap Reload.

## Branching and deploys
- `dev` is the default branch for daily commits. CI (`.github/workflows/ci.yml`) runs on pushes and PRs to `dev` and `main`; no deploy is triggered from `dev`.
- Release = manually merge `dev` into `main` (PR; the `check` job must pass). Production deploys from `main` (Vercel). `deploy.yml` is a manual GitHub Pages option.

## Security model
See [SECURITY.md](SECURITY.md). In short: strict CSP with `connect-src 'none'`, no `innerHTML`, no third-party code, validated imports.

## Known limits
- Browser storage can be cleared by the user or browser; `navigator.storage.persist()` is requested but not guaranteed. Export backups regularly.
- Snapshots share the browser profile with the main database; they are not a backup.
- The rest timer is in memory; a reload drops the running timer (the set keeps its rest start time).
- Desktop editing works on the desktop's own local database; moving edits to the phone is via export and merge import, not live sync.
- Not yet verified on a real phone or with Lighthouse, and the service-worker update flow is untested end to end.
