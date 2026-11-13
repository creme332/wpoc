# Architecture

## Principles
- Local-first: all data in IndexedDB on the device. No accounts, no server, no network calls.
- Zero runtime dependencies. Dev dependencies only: `typescript`, `esbuild`, `@types/node`.
- Pure logic is separate from DOM and storage so it can be unit tested.
- Speed of logging at the gym beats everything else.

## Stack
TypeScript (strict, ES modules) bundled by esbuild into `dist/app.js` and `dist/sw.js`. No UI framework; views build DOM through a small `h()` helper. Static hosting only.

## Modules
| File | Role |
|---|---|
| `src/types.ts` | Data model types |
| `src/db.ts` | IndexedDB wrapper: `get`, `getAll`, `getByIndex`, `put`, atomic `putMany`, meta helpers, `touch`, `uuid` |
| `src/logic.ts` | Pure: total load, draft pre-fill (`suggestDraft`), set/prescription formatting |
| `src/units.ts` | Pure: kg rounding and number/clock formatting |
| `src/seed.ts` | First-run exercises and the hard-coded routine; `newExercise` |
| `src/export.ts` | JSON backup via Web Share API or download |
| `src/rest.ts` | Rest timer bar; writes rest end only when the timer ran |
| `src/dom.ts` | `h()`, `mount()`, `snack()` (toast with Undo) |
| `src/views/home.ts` | Home: backup banner, start/resume, bodyweight, history |
| `src/views/workout.ts` | Active workout: cards, steppers, logging, undo, reorder, picker, summary, wake lock |
| `src/main.ts` | Boot: open DB, seed, persist request, service worker, route to resume or home |
| `src/sw.ts` | Cache-first app shell, versioned cache |

## Key flows
- **Start workout:** creates a `Workout` and copies each `RoutineExercise` into a `WorkoutExercise` in one transaction, so later routine edits never touch history.
- **Log a set:** the draft is pre-filled from the last working set in this workout, else the first working set of the previous session, else the prescription. Done writes a `SetRecord`, starts the rest timer if a target exists, and shows an Undo toast.
- **Undo / delete:** soft delete via `deletedAt`; undo removes it.
- **Resume:** boot looks for an `in_progress` workout and opens it directly.

## Security model
- CSP (meta tag): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`. `connect-src 'none'` means the browser blocks any network call the app might try to make.
- No `innerHTML`; user text is always rendered as text nodes.
- No third-party scripts, fonts or CDNs; no credentials stored.
- Hosting holds only code. Visitors only ever touch their own browser storage, so public hosting is safe.
- Not yet done (Phase 5): lint, CI, `npm audit` gate, import validation (import does not exist yet), Lighthouse pass.

## Known limits
- Browser storage can be cleared by the user or the browser; `navigator.storage.persist()` is requested but not guaranteed. Export backups regularly.
- Rest timer state is in memory; a reload drops the running timer (the set keeps its rest start time).
- The PWA icon is an SVG; add 192/512 px PNGs for reliable Android install prompts.
