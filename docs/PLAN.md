# Workout Tracker PWA: Plan (v2, revised after FITNESS_PRODUCT_CRITIQUE.md)

> **Status (all phases implemented in code):** Phases 0-5 are built and unit tested (`npm run check`), and the main flows were smoke-tested in desktop Chrome. **Not done:** the Phase 0 gate (3-5 real gym sessions to tune the logging interaction), testing on a real phone (wake lock, share sheet, install), the service-worker update flow end to end, and Lighthouse. Treat the UI as a prototype until it has survived real workouts.
>
> Implemented beyond the original plan text: a bodyweight prompt instead of a silent default, desktop-friendly export (download instead of share sheet), and exercise library management. Desktop *editing* uses the desktop's own database plus merge import (no live sync).

## Context
Weighted calisthenics tracking currently lives in a Samsung Notes bulleted list. Gym Day was dropped because it can't export data. The first plan was engineering-heavy and product-light; the critique (`FITNESS_PRODUCT_CRITIQUE.md`) correctly says the real test is whether logging a set with sweaty hands beats Samsung Notes.

**Product promise (every decision is checked against it):**
> A brutally fast weighted-calisthenics log that you own, can export, and can still read in ten years.

Decisions carried over: TypeScript PWA + IndexedDB, zero runtime deps, no hosted backend, no credentials in the app, file-based backup.

## What changed from v1
| Critique point | Change |
|---|---|
| Routines are only exercise lists | Real prescriptions (`RoutineExercise`), copied into the workout at start so template edits never rewrite history |
| PRs mislead when bodyweight changes | Store bodyweight per session; compute on total system load; a few meaningful PR categories only |
| Derived rest is unreliable | Remove derived rest. Store rest only when the timer is actually used. |
| Exercise model too rigid | Measurement dimensions + signed external load (assistance is negative load) instead of 3 types |
| Desktop read-only is a handicap | Phone is the authoritative device in v1; desktop viewer first, with a defined path to desktop editing via merge import (see below) |
| Data safety overstated | Honest messaging; snapshots go to a separate DB; backup is file-based and the UI says what is and isn't protected |
| Ceremony before gym usability | **Phase 0: prototype the logging flow and use it in real workouts before anything else.** Security/CI polish moves to the end. |
| Missing MVP features | Workout lifecycle, resume, previous sessions, undo, notes, supersets, summary, charts, wake lock (see MVP) |
| Features to demote | Rest averages, progression suggestions, plate calculator, text PR summary, backup encryption: all removed from scope |

## Stack
- **TypeScript (strict)**, ES modules, no UI framework, zero runtime dependencies.
- Dev deps only: `typescript`, `esbuild`. Tests with built-in `node --test`. Lint and CI added late (Phase 5).
- IndexedDB via a small typed wrapper (`db.ts`); typed repositories per store.
- Service worker + manifest for install and offline.
- Static hosting only; hosting holds code, never data.
- Charts: minimal inline SVG line chart (~80 lines). If it grows past that, cut features, not add a library.

## Units and canonical storage
- Store everything in **kg** (and seconds). Metric only: kg everywhere (stored, entered, displayed). No lb support, by design.
- Weight increments are configurable per exercise (default 1.25 kg).

## Data model (typed in `types.ts`; all records have UUID `id`, `updatedAt`, `deletedAt?`)
```
Exercise
  name, archived, notes
  tracks: { load: bool, reps: bool, duration: bool }   // measurement dimensions
  loadMode: 'added' | 'assisted' | 'none'              // assisted => entered as positive assistance, stored as signed external load (negative)
  bodyweightRelevant: bool                              // whether system load includes bodyweight (pull-up yes, barbell no)
  unilateral: bool
  incrementKg

Routine                      name, notes
RoutineExercise              routineId, exerciseId, order
                             plannedSets, repMin, repMax (or durationMin/Max)
                             targetRpe? , targetLoadKg?, targetRestSeconds?
                             supersetGroup?, notes

Workout
  status: planned | in_progress | completed | abandoned
  routineId?, startedAt, completedAt?, bodyweightKg, sessionRpe?, painFlag?, notes

WorkoutExercise              workoutId, exerciseId, order, notes
                             copied prescription fields (sets, rep range, target RPE/load/rest, supersetGroup)
                             exerciseName snapshot (so history stays readable if renamed)

Set
  workoutExerciseId, order
  externalLoadKg (signed: negative = assistance), reps?, durationSeconds?
  rpe?, setType: warmup | working | backoff | drop | failure
  completedAt, note?
  restTargetSeconds?, restStartedAt?, restEndedAt?   // only set when the timer is actually used

BodyweightEntry              date, kg
Meta                         schemaVersion, lastBackupAt, settings
```
Derived on read (never stored): total system load = bodyweightKg + externalLoadKg (when `bodyweightRelevant`), relative strength = total load / bodyweightKg, volume, estimated total-load 1RM.

## PRs (meaningful only)
Per exercise, working sets only (not warm-ups):
1. **Added-weight PR** (heaviest external load, any reps >= 1)
2. **Total-load PR** (heaviest system load)
3. **Rep PR at a load** (most reps at a given load bucket, shown only for the exercise's most-used loads, not every combination)
4. **Estimated total-load 1RM** (Epley applied to total system load, labelled "estimate")
5. **Longest hold** (duration exercises)
6. Volume PR per session (optional, later)

PR badge appears in the session summary, not as a pop-up on every set. Assisted exercises compare by lowest assistance.

## Backup and honest data safety
- Persistent banner/status line: **"Your data exists only on this device until you export a backup."** Shows last backup date; turns to a warning after N days or M workouts without one.
- `navigator.storage.persist()` requested; status shown in Settings.
- Backup = one JSON file (`workout-backup-YYYY-MM-DD.json`), shared through the Web Share API on Android or saved via `showSaveFilePicker` on desktop. CSV export as a second format.
- **CSV designed for analysis:** one row per set with workout date, exercise, order, set type, external load, bodyweight that day, total load, reps, duration, RPE, notes.
- **Local safety net** (not marketed as a backup): rolling snapshots written to a **separate IndexedDB database**, one at app start if the last is older than 24h, and one before every migration or import. Keep last 7. Covers app bugs and bad imports; does not cover cleared site data or a lost phone, and the UI says so.
- Import: validate fully before writing; choose merge or replace; snapshot first.
- Backup encryption: **dropped** (forgotten passphrase is another data-loss path).

## Desktop (phased)
- **v1:** phone is authoritative. Desktop runs the same app in viewer mode: "Open backup" loads a JSON file (`showOpenFilePicker` remembers the handle) and shows history, PRs, charts, and bodyweight.
- **v1.5 (not permanently read-only):** desktop can plan and edit routines and correct logs on its own local DB, then export a backup. Merge import (UUID + `updatedAt`, soft deletes, last-writer-wins per record) brings those edits into the phone. The record format already supports this; the work is the merge UI and conflict display.
- No sync server, no accounts.

## MVP scope (build only this)
1. Exercise library (measurement dimensions, load mode, increment)
2. Real prescribed routines (sets, rep range, target RPE/load/rest, supersets, notes)
3. **Extremely fast active-workout logging** (see interaction spec)
4. Previous-session context (last 2-3 sessions per exercise visible while logging)
5. Resume and edit workouts (lifecycle, crash-safe resume, undo, reorder, copy previous workout)
6. Accurate weighted-calisthenics PRs
7. Exercise history + basic progress chart (best set / estimated total-load 1RM over time)
8. JSON/CSV backup and restore with strong warnings
9. Bodyweight tracking (also feeds each workout's `bodyweightKg`, defaulting to the latest entry)
10. Session summary: working sets, volume, duration, PRs, notes

**Soon after:** session RPE/pain flag (fields exist from day one, UI later), set tags beyond warmup/working, exercise variants (grip, tempo, ROM), calendar and history search, desktop editing + merge.

**Explicitly out of scope:** derived rest averages, automated progression suggestions (only transparent notes like "you hit the top of the rep range twice" later), plate calculator, plain-text PR export, backup encryption, hand-polished chart library.

## Active-workout interaction spec (the thing to get right)
1. Opening the app lands on the **current session** (resume if in progress; otherwise one-tap "Start <next routine>" or "Start empty").
2. Each exercise card shows prescription ("4 x 6-8 @ RPE 8") and the **previous 2-3 sessions** as compact lines.
3. A set row is **pre-filled** (from the last session, or the prescription) and logged with **one tap on a big "Done" button**; the row turns into a completed set.
4. Logging a set **auto-starts the rest timer** from the target rest (if any); timer is skippable and stores rest only when used.
5. Load and reps adjust with **large +/- steppers** (configurable increment); keyboard entry is the fallback, never the default.
6. **Undo** snackbar after logging or deleting a set; completed sets are tap-to-edit.
7. Add set, reorder exercises, add an exercise mid-session, copy last set.
8. **Screen wake lock** during an in-progress workout.
9. 48px+ targets, high contrast, usable one-handed; no modals for the main path.

## Phases
**Phase 0: Logging prototype (gate).** Scaffold the minimum (`index.html`, `esbuild`, `db.ts`), implement only: exercises, one hard-coded routine, active-workout screen per the spec, previous-session display, undo, rest timer, wake lock, JSON export. Use it at the gym for 3-5 real workouts. **Exit criterion:** logging a set is no slower than Samsung Notes and feels better. Tune the interaction (tap counts, button sizes, stepper behavior) from real use before building further.
**Phase 1: Real data model.** Routine prescriptions, `WorkoutExercise` copies, workout lifecycle/resume, notes, supersets, copy previous workout, reorder.
**Phase 2: Payoff.** PR engine (`pr.ts`, tested), session summary, exercise history + progress chart, bodyweight log, per-session bodyweight.
**Phase 3: Safety.** Backup/restore with honest messaging, CSV analysis export, separate-DB snapshots, migrations, import validation and merge.
**Phase 4: Desktop.** Viewer mode first, then editing + merge import.
**Phase 5: Hardening (moved last, still done).** Strict lint, CSP via meta (`connect-src 'none'` is cheap, so add it early when scaffolding), `textContent`-only rendering (a habit from day one), service worker update flow, CI (typecheck, lint, test, build, `npm audit`), README with threat model and restore guide, Lighthouse/accessibility pass.

Cheap security habits that stay from day one: strict TS, no `innerHTML` with user data, no third-party scripts, runtime validation of imported files.

## File layout (in /Users/kelvin.cannoo/repos/archive/workout-poc)
```
index.html  manifest.webmanifest  package.json  tsconfig.json  build.mjs
src/ main.ts  types.ts  db.ts  units.ts  validate.ts  pr.ts  chart.ts
     backup.ts  import.ts  export.ts  dom.ts  sw.ts
     views/{workout,routines,exercises,history,bodyweight,settings,viewer}.ts
test/ pr.test.ts  units.test.ts  validate.test.ts  roundtrip.test.ts  merge.test.ts
```

## Verification
- **Phase 0 (most important):** real gym use over 3-5 sessions; note taps per set and friction; compare against Samsung Notes. Do not proceed until it passes.
- `node --test`: PR logic with changing bodyweight (e.g. +40 kg at 70 kg vs 80 kg ranks correctly; assisted work ranks by lower assistance), unit conversion round trip, workout lifecycle/resume, export-import round trip, merge conflict rules, rejection of malformed/oversized/wrong-version imports.
- Kill the tab mid-workout and reopen: the session resumes with all logged sets intact.
- Export JSON, clear site data, restore, and confirm identical data; open the CSV in a spreadsheet and check the joined bodyweight/total-load columns.
- Corrupt main DB, confirm recovery from the separate snapshot DB; confirm the banner copy about device-only data.
- Android Chrome: install, go offline, log a full workout, confirm wake lock during the workout.
- Desktop viewer: open a phone backup and confirm history and charts match; (v1.5) edit on desktop, export, merge into phone with no duplicates.
- Phase 5: `npm run typecheck && lint && test && build`, no CSP violations, no network requests, XSS probe string renders as text, Lighthouse PWA/accessibility >= 90.
