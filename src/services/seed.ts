import * as db from '../storage/db.ts';
import { DEFAULT_ROUTINE_NAMES, LEGACY_SEEDED, ROUTINE_VERSIONS, buildDefaults, makeExercise } from '../domain/defaults.ts';
import type { ExerciseInit } from '../domain/defaults.ts';
import type { Exercise } from '../domain/types.ts';

export function newExercise(init: ExerciseInit): Exercise {
  return makeExercise(init, db.uuid(), Date.now());
}

/**
 * Adds built-in routines not yet offered on this device (first run, or defaults added in a later release).
 * Offered names are recorded in meta `seededRoutines`, so a routine the user deletes or renames never comes back.
 */
export async function seedDefaults(): Promise<void> {
  if (db.inViewer()) return;
  const [exercises, routines] = await Promise.all([db.getAll('exercises'), db.getAll('routines')]);
  const recorded = await db.getMeta<string[] | null>('seededRoutines', null);
  const offered = exercises.length === 0 ? [] : (recorded ?? LEGACY_SEEDED);
  const skipRoutines = [...offered, ...routines.map((r) => r.name)];
  const d = buildDefaults(db.uuid, Date.now(), { existing: exercises, skipRoutines });
  // A routine created now is already current, so it must not be offered as an update.
  const versions = { ...(await db.getMeta<Record<string, number>>('routineVersions', {})) };
  for (const r of d.routines) versions[r.name] = ROUTINE_VERSIONS[r.name] ?? 1;
  await db.putMany([
    ...d.exercises.map((value) => ({ store: 'exercises' as const, value })),
    ...d.routines.map((value) => ({ store: 'routines' as const, value })),
    ...d.routineExercises.map((value) => ({ store: 'routineExercises' as const, value })),
    { store: 'meta', value: { key: 'routineVersions', value: versions } },
  ]);
  await db.setMeta('seededRoutines', DEFAULT_ROUTINE_NAMES);
}
