import type { Stores } from '../domain/types.ts';
import { STORE_NAMES } from '../domain/types.ts';

export class BackupError extends Error {}

type Check = (v: unknown) => boolean;
interface Field {
  check: Check;
  optional?: boolean;
}
const req = (check: Check): Field => ({ check });
const opt = (check: Check): Field => ({ check, optional: true });

const str = (max: number, min = 0): Check => (v) => typeof v === 'string' && v.length >= min && v.length <= max;
const num = (min: number, max: number): Check => (v) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const int = (min: number, max: number): Check => (v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const bool: Check = (v) => typeof v === 'boolean';
const oneOf = (...xs: string[]): Check => (v) => typeof v === 'string' && xs.includes(v);
const ts = num(0, 1e14);

const ID = req(str(64, 1));
const BASE = { id: ID, updatedAt: req(ts), deletedAt: opt(ts) };
const PRESCRIPTION = {
  plannedSets: opt(int(0, 100)),
  repMin: opt(num(0, 10_000)),
  repMax: opt(num(0, 10_000)),
  targetRpe: opt(num(0, 10)),
  targetLoadKg: opt(num(-1000, 1000)),
  targetRestSeconds: opt(num(0, 7200)),
  supersetGroup: opt(str(8)),
};

export const META_KEYS = ['bodyweightKg', 'lastBackupAt', 'schemaVersion'] as const;

const SPECS: Record<keyof Stores, Record<string, Field>> = {
  exercises: {
    ...BASE,
    name: req(str(80, 1)),
    archived: req(bool),
    notes: req(str(2000)),
    tracks: req((v) => {
      const t = v as Record<string, unknown> | null;
      return typeof t === 'object' && t !== null && bool(t['load']) && bool(t['reps']) && bool(t['duration']);
    }),
    loadMode: req(oneOf('added', 'assisted', 'none')),
    bodyweightRelevant: req(bool),
    unilateral: req(bool),
    incrementKg: req(num(0.01, 100)),
  },
  routines: { ...BASE, name: req(str(80, 1)), notes: req(str(2000)) },
  routineExercises: {
    ...BASE,
    ...PRESCRIPTION,
    routineId: ID,
    exerciseId: ID,
    order: req(int(0, 10_000)),
    notes: req(str(2000)),
  },
  workouts: {
    ...BASE,
    status: req(oneOf('planned', 'in_progress', 'completed', 'abandoned')),
    routineId: opt(str(64, 1)),
    startedAt: req(ts),
    completedAt: opt(ts),
    bodyweightKg: req(num(1, 1000)),
    sessionRpe: opt(num(0, 10)),
    painFlag: opt(bool),
    notes: req(str(5000)),
  },
  workoutExercises: {
    ...BASE,
    ...PRESCRIPTION,
    workoutId: ID,
    exerciseId: ID,
    exerciseName: req(str(80)),
    order: req(int(0, 10_000)),
    notes: req(str(2000)),
  },
  sets: {
    ...BASE,
    workoutExerciseId: ID,
    order: req(int(0, 100_000)),
    externalLoadKg: req(num(-1000, 1000)),
    reps: opt(int(0, 10_000)),
    durationSeconds: opt(num(0, 86_400)),
    rpe: opt(num(0, 10)),
    setType: req(oneOf('warmup', 'working', 'backoff', 'drop', 'failure')),
    side: opt(oneOf('left', 'right')),
    completedAt: req(ts),
    note: opt(str(2000)),
    restTargetSeconds: opt(num(0, 7200)),
    restStartedAt: opt(ts),
    restEndedAt: opt(ts),
  },
  bodyweight: {
    ...BASE,
    date: req((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)),
    kg: req(num(1, 1000)),
  },
  meta: {
    key: req(oneOf(...META_KEYS)),
    value: req(num(0, 1e14)),
  },
};

const MAX_RECORDS = 200_000;

export type RawStores = Record<string, unknown[]>;

/** Validates every record against the current schema. Throws BackupError on the first problem. */
export function validateStores(raw: RawStores): Stores {
  let total = 0;
  const out = {} as Record<string, unknown[]>;
  for (const name of STORE_NAMES) {
    const rows = raw[name] ?? [];
    if (!Array.isArray(rows)) throw new BackupError(`"${name}" must be a list`);
    total += rows.length;
    if (total > MAX_RECORDS) throw new BackupError('Too many records');
    const spec = SPECS[name];
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) {
        throw new BackupError(`${name}[${i}] is not an object`);
      }
      const rec = row as Record<string, unknown>;
      for (const [field, f] of Object.entries(spec)) {
        const v = rec[field];
        if (v === undefined) {
          if (!f.optional) throw new BackupError(`${name}[${i}].${field} is missing`);
        } else if (!f.check(v)) {
          throw new BackupError(`${name}[${i}].${field} is invalid`);
        }
      }
      const key = String(name === 'meta' ? rec['key'] : rec['id']);
      if (seen.has(key)) throw new BackupError(`${name}: duplicate id "${key}"`);
      seen.add(key);
    });
    out[name] = rows;
  }
  return out as unknown as Stores;
}
