---
description: Domain and data-model rules for the workout app
paths:
  - "src/domain/types.ts"
  - "src/storage/db.ts"
  - "src/domain/logic.ts"
  - "src/services/export.ts"
  - "src/services/seed.ts"
---

- Metric only: kg, seconds. No lb, no unit setting.
- Every record: UUID `id`, `updatedAt`, optional `deletedAt`. Soft delete only; restore by removing `deletedAt` (this is how Undo works). This also keeps backups mergeable across devices.
- `externalLoadKg` is signed; negative means assistance. `Exercise.bodyweightRelevant` decides whether total load includes bodyweight. Bodyweight is stored per workout (`Workout.bodyweightKg`).
- PRs (`src/domain/pr.ts`) use total system load, working sets only, and a small set of categories: added-weight, total-load, rep PR at common loads, estimated total-load 1RM, longest hold.
- Rest fields are written only when the rest timer ran.
- Workout lifecycle: `planned | in_progress | completed | abandoned`. An in-progress workout must survive a tab kill and resume.
- Backup/export is lossless JSON of every store plus `schemaVersion`; CSV is one row per set with bodyweight and total load joined.
- Changing a store shape requires a `DB_VERSION` bump and/or a `SCHEMA_VERSION` migration step (non-destructive), validator and test updates, and a pre-migration snapshot.
- Merges are last-writer-wins by `updatedAt`; always `db.touch()` when editing so merges stay correct.
