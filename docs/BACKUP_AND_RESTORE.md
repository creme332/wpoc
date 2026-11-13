# Backup and restore

> Your data exists only on this device until you export a backup.

The app stores data in the browser's IndexedDB. Clearing site data, uninstalling the browser, a browser fault or losing the phone destroys it. The only protection is a backup file you keep somewhere else.

## Making a backup (available now)
Home screen, **Export backup (JSON)**.
- Android: opens the share sheet; save to Google Drive, Files, email, etc.
- Desktop: downloads `workout-backup-YYYY-MM-DD.json`.

The home screen shows the last backup date and turns amber after 7 days without one. Keep several dated files; each is a restore point. Putting the backup folder in Drive/Syncthing, or under git, gives you version history for free.

## Format
```json
{
  "app": "workout-poc",
  "schemaVersion": 1,
  "exportedAt": 1731500000000,
  "stores": {
    "exercises": [], "routines": [], "routineExercises": [],
    "workouts": [], "workoutExercises": [], "sets": [],
    "bodyweight": [], "meta": []
  }
}
```
Plain, lossless, human-readable JSON: every record from every store, including soft-deleted ones. Field meanings are in [DATA_MODEL.md](DATA_MODEL.md). Weights are kg, durations seconds, timestamps epoch milliseconds.

## Restoring
**Import is not implemented yet** (planned Phase 3: validation, merge or replace, pre-import snapshot). Until then a backup is a readable archive, not a one-click restore.

Planned behavior:
- Validate the whole file (shape, types, ranges, size, `schemaVersion`) before writing anything.
- Take a safety snapshot first, then merge (by UUID and `updatedAt`) or replace.

## Planned safety net
Rolling snapshots in a separate IndexedDB database (taken at most daily, and before any migration or import, last 7 kept). They cover app bugs and bad imports. They do not protect against cleared site data or a lost phone, so they do not replace backups.

## Reading the data without the app
Open the JSON in any editor, or load `stores.sets` into a spreadsheet or script. A CSV export with bodyweight and total load joined per set is planned.
