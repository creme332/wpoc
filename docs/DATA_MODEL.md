# Data model

IndexedDB database `workout`, version 1. Types live in `src/types.ts`. Every record (except `meta`) has a UUID `id`, `updatedAt` (ms) and optional `deletedAt` (soft delete). All weights are kg, all durations seconds.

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
| `meta` | `key` | | `bodyweightKg`, `lastBackupAt` |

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
`workoutExerciseId`, `order`, `externalLoadKg` (signed), `reps?`, `durationSeconds?`, `rpe?`, `setType` (`warmup` | `working` | `backoff` | `drop` | `failure`), `completedAt`, `note?`, and rest fields `restTargetSeconds?`, `restStartedAt?`, `restEndedAt?`.

Rest fields exist only when the rest timer was used; rest is never derived from set timestamps.

## Derived values (computed on read, never stored)
- Total system load = `bodyweightKg + externalLoadKg` when `bodyweightRelevant`, else `externalLoadKg`.
- Relative strength = total load / bodyweight.
- Volume and estimated total-load 1RM (planned).

## Not yet implemented
PR calculation, snapshots store, schema migrations (only version 1 exists), UI for session RPE/pain flag.
