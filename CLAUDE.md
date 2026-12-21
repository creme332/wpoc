# Workout Log

Local-first, installable PWA for logging weighted calisthenics. Product promise: **a brutally fast weighted-calisthenics log that you own, can export, and can still read in ten years.** Judge every change against that sentence.

Status: all plan phases are implemented but unproven in real gym use. Keep UI changes small and driven by real feedback on logging speed. See `docs/PLAN.md`.

## Commands
- `npm run dev`: build + watch + serve `dist/` at http://localhost:9999
- `npm run build`: production build into `dist/` (esbuild; `app.js`, `sw.js`, static files)
- `npm run typecheck`: `tsc` (no emit)
- `npm run lint`: ESLint (bans innerHTML/eval etc.); `npm run check` runs typecheck + lint + test + build
- `npm test`: `node --test test/*.test.ts` (built-in runner, TS run via Node's type stripping)

Run typecheck and tests before declaring work done.

## Layout
Layered; a layer imports only from layers below it (ESLint `no-restricted-imports` enforces it). `src/` top to bottom:
- `app/`: composition root (`main`, `sw`); wires views and the viewer-mode observer
- `ui/`: `dom` (`h()`), `nav`, `chart`, `rest` (timer bar), `views/{home,workout,routines,history,body,settings}.ts`
- `services/`: use-cases: `importer`, `export`, `sessions`, `bodyweight`, `viewer`, `seed`, `upgrade`
- `storage/`: IndexedDB adapters: `db` (wrapper + read-only viewer mode), `snapshots` (separate DB)
- `format/` (pure): `validate`, `migrate`, `backup` (parse/serialize), `merge`, `csv`
- `domain/` (pure): `types`, `logic`, `units`, `pr` (PRs), `stats`, `calendar`, `search`, `defaults`
- `ui/` may read `storage/db` directly; nothing below `ui/` may touch the DOM
- `test/` unit tests (mirrors `src/`: `test/domain`, `test/format`), `docs/` architecture, data model, backup, security, plan, critique
- See `docs/ARCHITECTURE.md` for details

## Rules (details in `.claude/rules/`)
- **Metric only.** Weights are kg everywhere. No lb, no unit toggle, no conversion code.
- **Zero runtime dependencies.** Dev dependencies only (`typescript`, `esbuild`, `eslint`, `typescript-eslint`, `@types/node`). Do not add a framework or chart/UI library; ask first.
- **No `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `eval`.** Build DOM with `h()` / text nodes. CSP in `index.html` is `connect-src 'none'`: the app makes no network requests; do not loosen it without asking.
- **No credentials or tokens in the app**, and no hosted backend. Backup is a user-controlled JSON file.
- TypeScript strict. Use `import type` for types, `.ts` extensions in relative imports, and erasable syntax only (no enums, namespaces or parameter properties).
- Keep pure logic out of views so it can be tested with `node --test`.

## Domain rules
- Records have UUID `id`, `updatedAt`, optional `deletedAt` (soft delete). Mutate via `db.touch()`; never hard-delete user data.
- A workout copies the routine prescription into `WorkoutExercise` at start; editing a routine must never rewrite history.
- Assistance is a **negative** `externalLoadKg`; the UI shows it as a positive "Assistance" value.
- Total system load = bodyweight + external load (when `bodyweightRelevant`). PRs use total load, never added weight alone. Count working sets only, not warm-ups.
- Editing a built-in routine in `src/domain/defaults.ts`: bump its `version` and list dropped exercises in `removed` (keep them in `EX`), so existing installs are offered the change.
- Rest data (`restStartedAt`/`restEndedAt`) is stored only when the timer was actually used. Never derive "rest" from set timestamps.
- Schema changes: bump `DB_VERSION` (IndexedDB structure) and/or `SCHEMA_VERSION` in `src/format/migrate.ts`, add a `MIGRATIONS[n]` step (never delete data), and update `src/format/validate.ts` plus tests.
- Anything that reads user files must go through `parseBackup` (validate first, write after, snapshot before).
- In viewer mode every write throws; views must hide write controls when `db.inViewer()`.

## Agents (`.claude/agents/`)
- `ui-reviewer`: phone UI/UX review as designer + calisthenics athlete; runs `npm run shots` (Playwright devDependency; crawls the app and screenshots every reachable screen automatically, writes `.claude/screenshots/` + `manifest.json`; no per-screen upkeep)
- `code-reviewer`: diff review against these rules; `data-domain-auditor`: PR/load/backup/migration invariants; `docs-sync-checker`: docs vs code drift
- `routine-coach`: reviews the default routines in `src/domain/defaults.ts` as a strength coach (volume, balance, recovery, order); reads no personal training data
- All are report-only. `npm run shots` needs `npx playwright install chromium` once.

## Scope discipline
Out of scope unless the user asks: automated progression suggestions, plate calculator, backup encryption, derived rest averages, sync server/accounts, lb units. UI work is judged by taps per set and one-handed use at the gym.

## Git
Do not commit or push unless asked. Work happens on `dev` (default branch); `main` is the release branch, updated only by manually merging `dev` (CI `check` must pass). No deploy from `dev`.
