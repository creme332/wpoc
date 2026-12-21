# Data model

IndexedDB database `workout`, version 1. Types live in `src/domain/types.ts`. Every record (except `meta`) has a UUID `id`, `updatedAt` (ms) and optional `deletedAt` (soft delete). All weights are kg, all durations seconds.

## Diagram
Relationships are by id only (no enforced foreign keys). `WorkoutExercise` is a copy of `RoutineExercise` taken at workout start, so `Workout.routineId` is informational and routine edits never rewrite history. Every entity also has `id`, `updatedAt` and optional `deletedAt` (omitted below for brevity).

```mermaid
erDiagram
    EXERCISE ||--o{ ROUTINE_EXERCISE : "exerciseId"
    ROUTINE ||--o{ ROUTINE_EXERCISE : "routineId"
    ROUTINE |o--o{ WORKOUT : "routineId (optional)"
    WORKOUT ||--o{ WORKOUT_EXERCISE : "workoutId"
    EXERCISE ||--o{ WORKOUT_EXERCISE : "exerciseId"
    WORKOUT_EXERCISE ||--o{ SET_RECORD : "workoutExerciseId"
    ROUTINE_EXERCISE }o..o{ WORKOUT_EXERCISE : "prescription copied at start"

    EXERCISE {
        string name
        boolean archived
        string notes
        object tracks "load, reps, duration"
        LoadMode loadMode "added | assisted | none"
        boolean bodyweightRelevant
        boolean unilateral
        number incrementKg
    }
    ROUTINE {
        string name
        string notes
    }
    ROUTINE_EXERCISE {
        Id routineId FK
        Id exerciseId FK
        number order
        string notes
        Prescription prescription "plannedSets, repMin/Max, targetRpe, targetLoadKg, targetRestSeconds, supersetGroup"
    }
    WORKOUT {
        WorkoutStatus status "planned | in_progress | completed | abandoned"
        Id routineId FK "optional"
        number startedAt
        number completedAt "optional"
        number bodyweightKg
        number sessionRpe "optional"
        boolean painFlag "optional"
        string notes
    }
    WORKOUT_EXERCISE {
        Id workoutId FK
        Id exerciseId FK
        string exerciseName "snapshot"
        number order
        string notes
        Prescription prescription "copied from RoutineExercise"
    }
    SET_RECORD {
        Id workoutExerciseId FK
        number order
        number externalLoadKg "signed, negative = assistance"
        number reps "optional"
        number durationSeconds "optional"
        number rpe "optional"
        SetType setType "warmup | working | backoff | drop | failure"
        Side side "left | right, optional, unilateral exercises only"
        number completedAt
        string note "optional"
        number restTargetSeconds "only if timer used"
        number restStartedAt "only if timer used"
        number restEndedAt "only if timer used"
    }
    BODYWEIGHT_ENTRY {
        string date "YYYY-MM-DD, also the id"
        number kg
    }
    META {
        string key PK
        unknown value "bodyweightKg, lastBackupAt, schemaVersion"
    }
```

`BODYWEIGHT_ENTRY` and `META` stand alone: the latest bodyweight entry seeds `Workout.bodyweightKg` at workout start, but there is no stored link. `META` is per-device and never merged.

## Stores
| Store | Key | Indexes | Purpose |
|---|---|---|---|
| `exercises` | `id` | | Exercise library |
| `routines` | `id` | | Routine templates |
| `routineExercises` | `id` | `routineId` | Prescription per exercise in a routine |
| `workouts` | `id` | `status` | One session |
| `workoutExercises` | `id` | `workoutId`, `exerciseId` | Exercise in a session, with a copied prescription |
| `sets` | `id` | `workoutExerciseId` | Logged sets |
| `bodyweight` | `id` (= `YYYY-MM-DD`) | | Daily bodyweight |
| `meta` | `key` | | `bodyweightKg`, `lastBackupAt`, `schemaVersion`, `seededRoutines`, `routineVersions` |

## Exercise
`name`, `archived`, `notes`, `tracks {load, reps, duration}`, `loadMode` (`added` | `assisted` | `none`), `bodyweightRelevant`, `unilateral`, `incrementKg`.

- `assisted`: the user enters positive assistance; it is stored as a negative `externalLoadKg`.
- `bodyweightRelevant`: whether total system load includes bodyweight (pull-up yes, barbell squat no).

## Prescription (on `RoutineExercise` and copied to `WorkoutExercise`)
`plannedSets`, `repMin`, `repMax` (seconds for duration-only exercises), `targetRpe`, `targetLoadKg`, `targetRestSeconds`, `supersetGroup`.

## Workout
`status` (`planned` | `in_progress` | `completed` | `abandoned`), `routineId?`, `startedAt`, `completedAt?`, `bodyweightKg`, `sessionRpe?`, `painFlag?`, `notes`.

## WorkoutExercise
Copied prescription plus `exerciseName` (snapshot so history stays readable after a rename), `order`, `notes`.

## SetRecord
`workoutExerciseId`, `order`, `externalLoadKg` (signed), `reps?`, `durationSeconds?`, `rpe?`, `setType` (`warmup` | `working` | `backoff` | `drop` | `failure`), `side?` (`left` | `right`; set only for `unilateral` exercises, one set = one side done once, PRs and pre-fill are per side), `completedAt`, `note?`, and rest fields `restTargetSeconds?`, `restStartedAt?`, `restEndedAt?`.

Rest fields exist only when the rest timer was used; rest is never derived from set timestamps.

## Derived values (computed on read, never stored)
- Total system load = `bodyweightKg + externalLoadKg` when `bodyweightRelevant`, else `externalLoadKg`.
- Relative strength = total load / bodyweight.
- Volume and estimated total-load 1RM (planned).

## Other databases
- `workout-snapshots` (separate IndexedDB): `snapshots` (`id` = timestamp, `reason`, `data` = a full backup JSON string, last 7 kept) and `handles` (the remembered viewer file handle).

## Meta keys
`bodyweightKg` (latest entry, used as the default for new workouts), `lastBackupAt`, `schemaVersion`, `seededRoutines` (names of built-in routines already offered on this device; startup adds only built-ins not listed, so deleted or renamed ones stay gone), `routineVersions` (built-in routine name to the version last applied or declined on this device; missing means 1; cleared by a "replace" import). `seededRoutines` and `routineVersions` are not exported. Meta is per-device and is never merged on import.

## Workout bodyweight
`Workout.bodyweightKg` is captured at the start from the latest bodyweight entry (the app asks for one if none exists) and can be changed per session. PRs use this value, never the current one.

## Not yet implemented
UI for session RPE and the pain flag (fields exist), set types other than warm-up/working in the UI, exercise variants (grip/tempo/ROM).
