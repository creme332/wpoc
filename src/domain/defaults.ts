import type { Exercise, LoadMode, Prescription, Routine, RoutineExercise } from './types.ts';

export type ExerciseInit = Pick<Exercise, 'name' | 'loadMode' | 'bodyweightRelevant'> & {
  reps: boolean;
  duration: boolean;
  unilateral?: boolean;
};

export function makeExercise(init: ExerciseInit, id: string, now: number): Exercise {
  return {
    id,
    updatedAt: now,
    name: init.name,
    archived: false,
    notes: '',
    tracks: { load: init.loadMode !== 'none', reps: init.reps, duration: init.duration },
    loadMode: init.loadMode,
    bodyweightRelevant: init.bodyweightRelevant,
    unilateral: init.unilateral ?? false,
    incrementKg: 1.25,
  };
}

interface ExerciseDef {
  mode: LoadMode;
  /** system load includes bodyweight */
  bw: boolean;
  /** 'time' = tracked in seconds, no reps; 'both' = reps and seconds */
  kind?: 'time' | 'both';
  unilateral?: boolean;
}

const EX = {
  'Gymnastic bridge': { mode: 'none', bw: false, kind: 'time' },
  'Middle split': { mode: 'none', bw: false, kind: 'time' },
  'Pancake stretch': { mode: 'none', bw: false, kind: 'time' },
  'Front split': { mode: 'none', bw: false, kind: 'time', unilateral: true },
  'Skin the cat': { mode: 'none', bw: false, kind: 'both' },
  'Jump rope': { mode: 'none', bw: false, kind: 'time' },
  'Pull-up': { mode: 'added', bw: true },
  'Ring rows': { mode: 'added', bw: true },
  'Archer push-up': { mode: 'added', bw: true },
  'Elevated diamond push-up': { mode: 'added', bw: true },
  'Ring dip': { mode: 'added', bw: true },
  'Overhead tricep extension (rings)': { mode: 'none', bw: false },
  'Overhead tricep extension': { mode: 'added', bw: false },
  Kickbacks: { mode: 'added', bw: false },
  'Ring ab rollout': { mode: 'none', bw: false },
  'Hanging leg raise': { mode: 'added', bw: false },
  'L-sit compression': { mode: 'none', bw: false },
  'L-sit hold practice': { mode: 'none', bw: false, kind: 'time' },
  'Pull-up bar toe touches': { mode: 'none', bw: false },
  'Pistol squat': { mode: 'added', bw: true, unilateral: true },
  'Bulgarian split squat': { mode: 'added', bw: true, unilateral: true },
  'Reverse Nordic curl (band-assisted)': { mode: 'assisted', bw: true },
  'Ring hamstring curl': { mode: 'none', bw: false },
  'Standing calf raises': { mode: 'added', bw: true },
  'Wall sit': { mode: 'added', bw: true, kind: 'time' },
  'False grip dead hang': { mode: 'none', bw: false, kind: 'time' },
  'Chin-up': { mode: 'added', bw: true },
  'Handstand push-up (wall)': { mode: 'added', bw: true },
  'Ring push-up': { mode: 'added', bw: true },
  'Hammer curl': { mode: 'added', bw: false },
  'Bicep curl': { mode: 'added', bw: false },
  'Lateral raises': { mode: 'added', bw: false },
  'Ring face pull': { mode: 'none', bw: false },
  'Single-leg RDL': { mode: 'added', bw: false, unilateral: true },
} satisfies Record<string, ExerciseDef>;

export type ExName = keyof typeof EX;

/** [exercise, sets, min, max, targetKg | undefined, restSeconds]; min/max are seconds for time-based exercises. */
export type Row = [ExName, number, number, number, number | undefined, number];

const JUMP_ROPE: Row = ['Jump rope', 2, 60, 120, undefined, 45];

export interface RoutineDef {
  name: string;
  /** Bump on every change to `rows`, so installs that already have the routine are offered the update. */
  version: number;
  notes: string;
  rows: Row[];
  /** Exercises dropped by any version. Anything else not in `rows` is treated as the user's own and kept. */
  removed?: ExName[];
}

export const ROUTINES: RoutineDef[] = [
  {
    name: 'Back + Triceps',
    version: 3,
    removed: ['Overhead tricep extension (rings)'],
    notes: '',
    rows: [
      JUMP_ROPE,
      ['Pull-up', 3, 5, 8, 10, 180],
      ['Ring rows', 3, 8, 12, 10, 120],
      ['Archer push-up', 2, 6, 10, undefined, 120],
      ['Ring dip', 2, 6, 10, 10, 180],
      ['Ring face pull', 3, 12, 20, undefined, 60],
      ['Overhead tricep extension', 2, 6, 10, 5, 90],
      ['Kickbacks', 2, 12, 15, 5, 60],
      ['Elevated diamond push-up', 2, 8, 15, undefined, 90],
    ],
  },
  {
    name: 'Abs',
    version: 2,
    notes: '',
    rows: [
      JUMP_ROPE,
      ['Ring ab rollout', 2, 6, 10, undefined, 120],
      ['Hanging leg raise', 2, 8, 12, 5, 90],
      ['L-sit compression', 2, 10, 15, undefined, 60],
      ['L-sit hold practice', 3, 10, 30, undefined, 60],
      ['Pull-up bar toe touches', 2, 6, 10, undefined, 90],
    ],
  },
  {
    name: 'Leg',
    version: 2,
    removed: ['Wall sit'],
    notes: 'Wear futsal shoes',
    rows: [
      JUMP_ROPE,
      ['Pistol squat', 2, 5, 8, undefined, 180],
      ['Bulgarian split squat', 2, 8, 12, 10, 120],
      ['Reverse Nordic curl (band-assisted)', 2, 8, 12, undefined, 90],
      ['Ring hamstring curl', 3, 8, 12, undefined, 90],
      ['Standing calf raises', 2, 12, 20, 10, 90],
      ['Single-leg RDL', 2, 8, 12, 5, 90],
    ],
  },
  {
    name: 'Chest + Biceps + Shoulders',
    version: 2,
    notes: '',
    rows: [
      JUMP_ROPE,
      ['False grip dead hang', 2, 20, 45, undefined, 90],
      ['Chin-up', 2, 3, 7, 10, 180],
      ['Handstand push-up (wall)', 2, 4, 8, undefined, 180],
      ['Ring push-up', 2, 8, 12, 10, 120],
      ['Hammer curl', 2, 8, 12, 10, 90],
      ['Bicep curl', 2, 10, 15, 10, 90],
      ['Lateral raises', 2, 12, 20, 5, 60],
    ],
  },
  {
    name: 'Flexibility',
    version: 1,
    notes: 'Rest-day mobility. Holds are in seconds; note depth in the set note.',
    rows: [
      ['Gymnastic bridge', 2, 20, 45, undefined, 45],
      ['Front split', 2, 30, 60, undefined, 30],
      ['Middle split', 2, 30, 60, undefined, 30],
      ['Pancake stretch', 2, 30, 60, undefined, 30],
      ['Skin the cat', 2, 3, 5, undefined, 60],
    ],
  },
];

export interface Defaults {
  exercises: Exercise[];
  routines: Routine[];
  routineExercises: RoutineExercise[];
}

/** Names of every built-in routine. */
export const DEFAULT_ROUTINE_NAMES: string[] = ROUTINES.map((r) => r.name);

/** Current version of every built-in routine, by name. */
export const ROUTINE_VERSIONS: Record<string, number> = Object.fromEntries(ROUTINES.map((r) => [r.name, r.version]));

/** Built-in routines that shipped before `seededRoutines` meta existed; treated as already offered. */
export const LEGACY_SEEDED: string[] = ['Back + Triceps', 'Abs', 'Leg', 'Chest + Biceps + Shoulders'];

export interface DefaultsOptions {
  /** Existing exercises: reused by name instead of duplicated, and not returned. */
  existing?: Exercise[];
  /** Routine names to leave out (already offered or already present). */
  skipRoutines?: Iterable<string>;
}

export function defaultExercise(name: ExName, id: string, now: number): Exercise {
  const def: ExerciseDef = EX[name];
  return makeExercise(
    { name, loadMode: def.mode, bodyweightRelevant: def.bw, reps: def.kind !== 'time', duration: def.kind !== undefined, unilateral: def.unilateral },
    id,
    now,
  );
}

export const rowPrescription = ([, sets, min, max, kg, rest]: Row): Prescription => ({
  plannedSets: sets,
  repMin: min,
  repMax: max,
  targetRestSeconds: rest,
  ...(kg !== undefined ? { targetLoadKg: kg } : {}),
});

/** The built-in first-run library and routines (weighted calisthenics split). */
export function buildDefaults(newId: () => string, now: number, opts: DefaultsOptions = {}): Defaults {
  const exercises = new Map<ExName, Exercise>();
  const reused = new Map<string, Exercise>((opts.existing ?? []).filter((e) => e.deletedAt === undefined).map((e) => [e.name, e]));
  const skip = new Set(opts.skipRoutines ?? []);
  const get = (name: ExName): Exercise => {
    const old = reused.get(name);
    if (old) return old;
    let ex = exercises.get(name);
    if (!ex) {
      ex = defaultExercise(name, newId(), now);
      exercises.set(name, ex);
    }
    return ex;
  };

  const routines: Routine[] = [];
  const routineExercises: RoutineExercise[] = [];
  for (const r of ROUTINES) {
    if (skip.has(r.name)) continue;
    const routine: Routine = { id: newId(), updatedAt: now, name: r.name, notes: r.notes };
    routines.push(routine);
    r.rows.forEach((row, order) => {
      routineExercises.push({
        id: newId(),
        updatedAt: now,
        routineId: routine.id,
        exerciseId: get(row[0]).id,
        order,
        notes: '',
        ...rowPrescription(row),
      });
    });
  }
  return { exercises: [...exercises.values()], routines, routineExercises };
}
