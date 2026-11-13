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

## Other databases
- `workout-snapshots` (separate IndexedDB): `snapshots` (`id` = timestamp, `reason`, `data` = a full backup JSON string, last 7 kept) and `handles` (the remembered viewer file handle).

## Meta keys
`bodyweightKg` (latest entry, used as the default for new workouts), `lastBackupAt`, `schemaVersion`. Meta is per-device and is never merged on import.

## Workout bodyweight
`Workout.bodyweightKg` is captured at the start from the latest bodyweight entry (the app asks for one if none exists) and can be changed per session. PRs use this value, never the current one.

## Not yet implemented
UI for session RPE and the pain flag (fields exist), set types other than warm-up/working in the UI, exercise variants (grip/tempo/ROM).
