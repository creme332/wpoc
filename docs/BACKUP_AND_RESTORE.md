# Backup and restore

> Your data exists only on this device until you export a backup.

The app stores data in the browser's IndexedDB. Clearing site data, removing the browser, a browser fault or losing the phone destroys it. The only real protection is a backup file kept somewhere else.

## Making a backup
Data tab, **Export backup (JSON)** (also on the Train screen).
- Phone: opens the share sheet; save to Google Drive, Files, email, etc. If the browser refuses to share the file (Chrome on Android does not allow `.json`), it is saved to Downloads instead.
- Desktop: downloads `workout-backup-YYYY-MM-DD.json`.

The app shows the last backup date and turns amber after 7 days without one. Keep several dated files; each is a restore point. Putting the backup folder in Drive/Syncthing, or under git, gives you version history for free.

**Export CSV** produces two files: sets (one row per set with date, exercise, set type, side, external load, bodyweight, total load, reps, duration, RPE, notes, rest) and bodyweight. Open them in any spreadsheet.

## Format
```json
{
  "app": "workout-poc",
  "schemaVersion": 2,
  "exportedAt": 1731500000000,
  "stores": {
    "exercises": [], "routines": [], "routineExercises": [],
    "workouts": [], "workoutExercises": [], "sets": [],
    "bodyweight": [], "meta": []
  }
}
```
Plain, lossless JSON: every record, including soft-deleted ones. Field meanings are in [DATA_MODEL.md](DATA_MODEL.md). Weights are kg, durations seconds, timestamps epoch milliseconds. Only `bodyweightKg`, `lastBackupAt` and `schemaVersion` are exported from `meta`.

## Restoring
Data tab, **Restore from a backup file**. The file is fully validated first (a bad file is rejected with a reason and nothing is changed), then you choose:
- **Merge (recommended):** brings in records you do not have and newer versions of ones you do (by `updatedAt`); never creates duplicates. Use it to combine phone and desktop data, or to restore onto a device that has some data.
- **Replace everything:** atomically swaps all data for the file's contents (asks to confirm).

A safety snapshot is taken before either.

## Safety snapshots
Automatic copies kept in a separate IndexedDB database: at most one per day (at app start), plus one before every import, restore and migration; the last 7 are kept. **Restore** from the Data tab. They protect against app bugs and bad imports. They do not protect against clearing site data or losing the phone, because they live in the same browser profile.

## Desktop: view a phone backup (read-only)
Data tab, **Open backup file** (on Chrome the app remembers the file, so after Drive/Syncthing delivers a newer one, **Reload file** is one click). History, exercise PRs and charts, and bodyweight work as normal; every write is disabled, and your own data on that device is untouched.

To edit on desktop instead: use the app normally there (it has its own local data), export a backup, and **merge** it into the phone.

## Schema versions
`schemaVersion` is checked on import. Older backups are migrated forward step by step (migrations never delete data). A backup from a newer app version is refused until you update the app.

## Reading the data without the app
Open the JSON in any editor, or load `stores.sets` into a spreadsheet or script. The CSV export is the easiest path for analysis.
