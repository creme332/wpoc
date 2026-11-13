# Fitness Product Critique

## Verdict

The engineering plan is thoughtful, but the fitness product is underdesigned. Right now it is closer to a highly secure spreadsheet with a rest timer than a genuinely good training companion.

## What is good

- Local-first, offline, exportable data is exactly right.
- Prefilling the previous session will save real gym time.
- Exercise IDs, archiving, soft deletes, and lossless export show good long-term thinking.
- Warm-up set distinction, RPE, bodyweight tracking, and routine flexibility are sensible.
- Avoiding accounts and subscriptions gives the app a legitimate reason to exist.

## What is currently weak

### 1. Routine templates are only exercise lists

A routine containing only `exerciseIds[]` is barely a routine. It cannot represent:

- 4 x 6-8
- Target RPE or RIR
- Planned load
- Rest target
- Warm-up versus working sets
- Supersets
- Exercise-specific notes
- Progression rules

Add a `routineExercises` or `prescriptions` model containing exercise order, planned sets, rep or time range, target intensity, and rest. When a workout begins, copy that prescription into the workout so later template edits do not rewrite history.

### 2. The PR system will lie for weighted calisthenics

Best weight per rep count and an Epley estimated 1RM are inadequate when bodyweight changes.

A +40 kg pull-up at 70 kg bodyweight is not directly comparable to +40 kg at 80 kg. Applying Epley only to added weight produces misleading results. Retain:

- Added load
- Bodyweight on the session date
- Total system load
- Reps
- Relative strength
- Assistance, if applicable

Useful PR categories include added-weight PR, total-load PR, rep PR at a load, estimated total-load 1RM, longest hold, and possibly volume PR. Avoid awarding a PR for every obscure rep and load combination; that quickly becomes meaningless.

### 3. Derived rest time is unreliable

Deriving rest from timestamps between sets measures phone interaction, not physiological rest.

It breaks when someone:

- Alternates exercises or performs supersets
- Gets interrupted
- Enters a set late
- Edits an earlier set
- Warms up another movement
- Leaves the app open

Store timer start, completion, and target rest when the timer is actually used. Otherwise call the derived value "time between logged sets," not rest time. Average rest per exercise based on the proposed model would be poor-quality data.

### 4. The exercise model is too simplistic

`weight_reps | reps | time` cannot comfortably represent:

- Weighted holds
- Assisted movements
- Band resistance
- Negative or eccentric work
- Unilateral exercises
- Distance or carries
- Tempo prescriptions
- Partial versus full range of motion

For weighted calisthenics, assistance matters especially: a band-assisted pull-up needs a clearly different load interpretation from a weighted pull-up. Do not build an enormous taxonomy, but support measurement dimensions and signed external load rather than three rigid exercise types.

### 5. Desktop read-only is an arbitrary handicap

Disabling desktop writes creates friction without delivering much safety. Athletes may want to plan routines, correct logs, inspect history, and enter data on desktop.

If multi-device editing is too complicated, define one file or device as authoritative initially. Do not permanently make an otherwise capable interface artificially read-only.

### 6. Data safety is overstated

Rolling snapshots inside the same browser database do not protect against cleared site data, browser failure, a lost phone, or whole-database corruption. Manual backups help only when the athlete remembers to make them.

The product must clearly say:

> Your data exists only on this device until you export a backup.

Full snapshots after every workout may also become wasteful. A separate backup database or periodic exported file would provide more meaningful isolation.

### 7. Engineering ceremony comes before proving gym usability

Strict configuration, CSP, CI, and a threat model are valuable. However, the existential question is whether logging a set with sweaty hands is faster than using Samsung Notes.

Prototype and test this flow first:

1. Open the current session.
2. See previous performance.
3. Record a completed set in one or two taps.
4. Start the rest timer automatically.
5. Adjust load or reps without fighting a keyboard.
6. Undo mistakes immediately.

If this interaction is slow, security polish and Lighthouse scores will not save the app.

## Important missing features

### For the actual MVP

- Workout lifecycle: planned, in progress, completed, and abandoned.
- Start and end timestamps plus session duration.
- Crash-safe resume of an unfinished workout.
- Prescribed versus completed sets.
- Rep ranges, planned load, target RPE or RIR, and target rest.
- Previous two or three sessions visible while logging, not merely a prefilled value.
- Per-exercise and per-set notes.
- Copy previous workout or session.
- Undo set deletion and easy correction of data-entry mistakes.
- Exercise reordering during a session.
- Superset or circuit grouping.
- Session summary: working sets, volume, duration, PRs, and notes.
- Exercise history and a basic progress chart. This is the payoff for logging and should not be deferred.
- Bodyweight captured or selected for weighted-calisthenics calculations.
- Routine versioning through workout snapshots.
- Unit conversion using canonical stored values, preferably kg internally with kg/lb display.
- Optional screen-wake lock during an active workout.
- Large increment and decrement controls with sensible defaults for one-handed use.

### Useful soon afterward

- Session RPE and a simple pain or discomfort flag.
- Set tags such as warm-up, working, back-off, drop set, and failure.
- Exercise variants such as grip, equipment, tempo, and range of motion.
- Calendar and history search.
- CSV export designed for analysis, with bodyweight and total load joined onto each set.
- Configurable rest targets per prescribed exercise.

## Features to demote or remove

- Average rest per exercise until rest measurement is trustworthy.
- Generic progression suggestions. Bad automated coaching is worse than no coaching. Start with transparent observations such as, "You reached the top of your target rep range twice."
- Plate calculator unless barbell work is genuinely in scope.
- Plain-text PR summary before useful workout history exists.
- Hand-drawn SVG charts if they consume meaningful development time.
- Backup encryption before ordinary backup and restoration are effortless. Forgotten passphrases create another data-loss path.
- Full production-security polish before the logging interaction has been tested during several real workouts.

## Better minimal data shape

```text
RoutineExercise
  routineId, exerciseId, order
  plannedSets, repMin, repMax
  targetRpe or targetRir
  targetLoad, targetRestSeconds
  supersetGroup, notes

WorkoutExercise
  workoutId, exerciseId, order
  copied prescription fields
  notes

Workout
  startedAt, completedAt, status
  bodyweightKg, sessionRpe, notes

Set
  workoutExerciseId, order
  loadKg, assistanceKg
  reps, durationSeconds
  rpe or rir
  setType, completedAt
  restTargetSeconds, measuredRestSeconds
```

## Recommended MVP

Build only:

1. Exercise library.
2. Real prescribed routines.
3. Extremely fast active-workout logging.
4. Previous-session context.
5. Resume and edit workouts.
6. Accurate weighted-calisthenics PR calculations.
7. Exercise history and basic charts.
8. JSON and CSV backup, restoration, and strong backup warnings.
9. Bodyweight tracking because it affects performance calculations.

The concept is good. The strongest differentiator is not "a secure PWA with zero dependencies" because athletes generally do not care about the implementation. The useful product promise is:

> A brutally fast weighted-calisthenics log that you own, can export, and can still read in ten years.

Design every decision around that sentence.
