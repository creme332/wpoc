export type Id = string;

export interface Base {
  id: Id;
  updatedAt: number;
  deletedAt?: number;
}

export type LoadMode = 'added' | 'assisted' | 'none';
export type Side = 'left' | 'right';
export const SIDES: Side[] = ['left', 'right'];
export type SetType = 'warmup' | 'working' | 'backoff' | 'drop' | 'failure';
export type WorkoutStatus = 'planned' | 'in_progress' | 'completed' | 'abandoned';

export interface Exercise extends Base {
  name: string;
  archived: boolean;
  notes: string;
  tracks: { load: boolean; reps: boolean; duration: boolean };
  /** assisted: entered as positive assistance, stored as negative external load */
  loadMode: LoadMode;
  /** whether system load includes bodyweight (pull-up yes, barbell no) */
  bodyweightRelevant: boolean;
  unilateral: boolean;
  incrementKg: number;
}

export interface Routine extends Base {
  name: string;
  notes: string;
}

/** Prescription fields shared by RoutineExercise and WorkoutExercise. repMin/repMax are seconds for duration-only exercises. */
export interface Prescription {
  plannedSets?: number;
  repMin?: number;
  repMax?: number;
  targetRpe?: number;
  targetLoadKg?: number;
  targetRestSeconds?: number;
  supersetGroup?: string;
}

export interface RoutineExercise extends Base, Prescription {
  routineId: Id;
  exerciseId: Id;
  order: number;
  notes: string;
}

export interface Workout extends Base {
  status: WorkoutStatus;
  routineId?: Id;
  startedAt: number;
  completedAt?: number;
  bodyweightKg: number;
  sessionRpe?: number;
  painFlag?: boolean;
  notes: string;
}

/** A copy of the prescription taken when the workout starts, so routine edits never rewrite history. */
export interface WorkoutExercise extends Base, Prescription {
  workoutId: Id;
  exerciseId: Id;
  exerciseName: string;
  order: number;
  notes: string;
}

export interface SetRecord extends Base {
  workoutExerciseId: Id;
  order: number;
  /** signed: negative = assistance */
  externalLoadKg: number;
  reps?: number;
  durationSeconds?: number;
  rpe?: number;
  setType: SetType;
  /** only for unilateral exercises: one set = one side done once */
  side?: Side;
  completedAt: number;
  note?: string;
  /** rest fields are only written when the rest timer was actually used */
  restTargetSeconds?: number;
  restStartedAt?: number;
  restEndedAt?: number;
}

export interface BodyweightEntry extends Base {
  /** local date, YYYY-MM-DD (also the id) */
  date: string;
  kg: number;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export interface Stores {
  exercises: Exercise[];
  routines: Routine[];
  routineExercises: RoutineExercise[];
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: SetRecord[];
  bodyweight: BodyweightEntry[];
  meta: MetaRecord[];
}
export type StoreName = keyof Stores;
export const STORE_NAMES: StoreName[] = [
  'exercises',
  'routines',
  'routineExercises',
  'workouts',
  'workoutExercises',
  'sets',
  'bodyweight',
  'meta',
];

export type StoreMap = { [S in StoreName]: Stores[S][number] };
/** One record write; `putMany` applies a list of these atomically. */
export type Write = { [S in StoreName]: { store: S; value: StoreMap[S] } }[StoreName];
