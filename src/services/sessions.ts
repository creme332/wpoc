import * as db from '../storage/db.ts';
import type { SessionSets } from '../domain/pr.ts';
import type { Id } from '../domain/types.ts';

export const live = <T extends { deletedAt?: number }>(xs: T[]): T[] => xs.filter((x) => x.deletedAt === undefined);

/** Completed sessions of one exercise, oldest first (sets include warm-ups; callers filter). */
export async function exerciseSessions(exerciseId: Id, excludeWorkoutId?: Id): Promise<SessionSets[]> {
  const wes = live(await db.getByIndex('workoutExercises', 'exerciseId', exerciseId)).filter(
    (we) => we.workoutId !== excludeWorkoutId,
  );
  const byWorkout = new Map<Id, SessionSets>();
  for (const we of wes) {
    const w = await db.get('workouts', we.workoutId);
    if (!w || w.deletedAt !== undefined || w.status !== 'completed') continue;
    const sets = live(await db.getByIndex('sets', 'workoutExerciseId', we.id));
    const existing = byWorkout.get(w.id);
    if (existing) existing.sets.push(...sets);
    else byWorkout.set(w.id, { workoutId: w.id, startedAt: w.startedAt, bodyweightKg: w.bodyweightKg, sets });
  }
  return [...byWorkout.values()].sort((a, b) => a.startedAt - b.startedAt);
}

/** Latest recorded bodyweight, or undefined if the user has never entered one. */
export async function currentBodyweightKg(): Promise<number | undefined> {
  const latest = live(await db.getAll('bodyweight')).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (latest) return latest.kg;
  return db.getMeta<number | undefined>('bodyweightKg', undefined);
}
