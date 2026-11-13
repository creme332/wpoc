import * as db from './db.ts';
import type { Exercise, Routine, RoutineExercise } from './types.ts';

type ExerciseInit = Pick<Exercise, 'name' | 'loadMode' | 'bodyweightRelevant'> & {
  reps: boolean;
  duration: boolean;
};

export function newExercise(init: ExerciseInit): Exercise {
  return {
    id: db.uuid(),
    updatedAt: Date.now(),
    name: init.name,
    archived: false,
    notes: '',
    tracks: { load: init.loadMode !== 'none', reps: init.reps, duration: init.duration },
    loadMode: init.loadMode,
    bodyweightRelevant: init.bodyweightRelevant,
    unilateral: false,
    incrementKg: 1.25,
  };
}

/** First-run data: a small exercise library and one hard-coded routine (Phase 0 prototype). */
export async function seedIfEmpty(): Promise<void> {
  if ((await db.getAll('exercises')).length > 0) return;

  const pullUp = newExercise({ name: 'Weighted pull-up', loadMode: 'added', bodyweightRelevant: true, reps: true, duration: false });
  const dip = newExercise({ name: 'Weighted dip', loadMode: 'added', bodyweightRelevant: true, reps: true, duration: false });
  const legRaise = newExercise({ name: 'Hanging leg raise', loadMode: 'none', bodyweightRelevant: false, reps: true, duration: false });
  const lSit = newExercise({ name: 'L-sit', loadMode: 'none', bodyweightRelevant: false, reps: false, duration: true });
  const assisted = newExercise({ name: 'Band-assisted pull-up', loadMode: 'assisted', bodyweightRelevant: true, reps: true, duration: false });

  const routine: Routine = { id: db.uuid(), updatedAt: Date.now(), name: 'Pull / Push A', notes: '' };
  const re = (order: number, ex: Exercise, p: Partial<RoutineExercise>): RoutineExercise => ({
    id: db.uuid(),
    updatedAt: Date.now(),
    routineId: routine.id,
    exerciseId: ex.id,
    order,
    notes: '',
    ...p,
  });

  await db.putMany([
    ...[pullUp, dip, legRaise, lSit, assisted].map((value) => ({ store: 'exercises' as const, value })),
    { store: 'routines', value: routine },
    ...[
      re(0, pullUp, { plannedSets: 4, repMin: 5, repMax: 6, targetRpe: 8, targetRestSeconds: 180 }),
      re(1, dip, { plannedSets: 4, repMin: 6, repMax: 8, targetRpe: 8, targetRestSeconds: 150 }),
      re(2, legRaise, { plannedSets: 3, repMin: 8, repMax: 12, targetRestSeconds: 90 }),
      re(3, lSit, { plannedSets: 3, repMin: 20, repMax: 30, targetRestSeconds: 60 }),
    ].map((value) => ({ store: 'routineExercises' as const, value })),
  ]);
}
