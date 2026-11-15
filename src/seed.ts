import * as db from './db.ts';
import { buildDefaults, makeExercise } from './defaults.ts';
import type { ExerciseInit } from './defaults.ts';
import type { Exercise } from './types.ts';

export function newExercise(init: ExerciseInit): Exercise {
  return makeExercise(init, db.uuid(), Date.now());
}

/** First-run data: the built-in exercise library and routines. */
export async function seedIfEmpty(): Promise<void> {
  if ((await db.getAll('exercises')).length > 0) return;
  const d = buildDefaults(db.uuid, Date.now());
  await db.putMany([
    ...d.exercises.map((value) => ({ store: 'exercises' as const, value })),
    ...d.routines.map((value) => ({ store: 'routines' as const, value })),
    ...d.routineExercises.map((value) => ({ store: 'routineExercises' as const, value })),
  ]);
}
