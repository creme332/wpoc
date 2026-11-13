# Workout Log

Local-first, installable PWA for logging weighted calisthenics. Product promise: **a brutally fast weighted-calisthenics log that you own, can export, and can still read in ten years.** Judge every change against that sentence.

Status: Phase 0 (logging prototype). See `docs/PLAN.md` for phases and the gate before building further.

## Commands
- `npm run dev`: build + watch + serve `dist/` at http://localhost:8080
- `npm run build`: production build into `dist/` (esbuild; `app.js`, `sw.js`, static files)
- `npm run typecheck`: `tsc` (no emit)
- `npm test`: `node --test test/*.test.ts` (built-in runner, TS run via Node's type stripping)

Run typecheck and tests before declaring work done.

## Layout
- `src/types.ts` data model; `src/db.ts` IndexedDB wrapper (typed stores, `putMany` for atomic multi-store writes)
- `src/logic.ts` + `src/units.ts` pure functions (no DOM, no IndexedDB): unit-testable
- `src/views/` DOM views (`home.ts`, `workout.ts`); `src/dom.ts` `h()` helper; `src/rest.ts` rest timer; `src/export.ts` backup
- `test/` unit tests for pure logic
- `docs/` architecture, data model, backup guide, plan, product critique

## Rules (details in `.claude/rules/`)
- **Metric only.** Weights are kg everywhere. No lb, no unit toggle, no conversion code.
- **Zero runtime dependencies.** Dev dependencies only (`typescript`, `esbuild`, `@types/node`). Do not add a framework or chart/UI library; ask first.
- **No `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `eval`.** Build DOM with `h()` / text nodes. CSP in `index.html` is `connect-src 'none'`: the app makes no network requests; do not loosen it without asking.
- **No credentials or tokens in the app**, and no hosted backend. Backup is a user-controlled JSON file.
- TypeScript strict. Use `import type` for types, `.ts` extensions in relative imports, and erasable syntax only (no enums, namespaces or parameter properties).
- Keep pure logic out of views so it can be tested with `node --test`.

## Domain rules
- Records have UUID `id`, `updatedAt`, optional `deletedAt` (soft delete). Mutate via `db.touch()`; never hard-delete user data.
- A workout copies the routine prescription into `WorkoutExercise` at start; editing a routine must never rewrite history.
- Assistance is a **negative** `externalLoadKg`; the UI shows it as a positive "Assistance" value.
- Total system load = bodyweight + external load (when `bodyweightRelevant`). PRs use total load, never added weight alone. Count working sets only, not warm-ups.
- Rest data (`restStartedAt`/`restEndedAt`) is stored only when the timer was actually used. Never derive "rest" from set timestamps.
- Schema changes: bump `DB_VERSION`/`schemaVersion`, write a migration, and never delete data in a migration.

## Scope discipline
Out of scope unless the user asks: automated progression suggestions, plate calculator, backup encryption, derived rest averages, sync server/accounts. UI work is judged by taps per set and one-handed use at the gym.

## Git
Do not commit or push unless asked. Default branch is `main`.
