import { defaultExercise, rowPrescription } from './defaults.ts';
import type { RoutineDef } from './defaults.ts';
import type { Exercise, Prescription, Routine, RoutineExercise, Write } from './types.ts';

export interface RoutineUpdatePlan {
  /** Human-readable change list; empty when the routine already matches. */
  changes: string[];
  writes: Write[];
}

/** Early builds shipped names such as "Weighted pull-up"; treat them as the same exercise. */
const nameKey = (name: string): string => name.trim().toLowerCase().replace(/^weighted /, '');

const range = (p: Prescription): string =>
  p.repMin === p.repMax ? String(p.repMin ?? 'none') : `${p.repMin ?? '?'}–${p.repMax ?? '?'}`;

function describe(ex: Exercise, old: Prescription, next: Prescription): string | undefined {
  const parts: string[] = [];
  if (old.plannedSets !== next.plannedSets) parts.push(`${old.plannedSets ?? 'no'} → ${next.plannedSets} sets`);
  if (range(old) !== range(next)) parts.push(`${range(old)} → ${range(next)} ${ex.tracks.reps ? 'reps' : 's'}`);
  if (old.targetRestSeconds !== next.targetRestSeconds) parts.push(`rest ${old.targetRestSeconds ?? 'none'} → ${next.targetRestSeconds} s`);
  return parts.length > 0 ? `${ex.name}: ${parts.join(', ')}` : undefined;
}

/**
 * Brings a stored routine up to its shipped definition. Sets, range, rest and order come from the definition;
 * target load, RPE, superset and notes stay the user's, and so do exercises they added themselves.
 */
export function planRoutineUpdate(
  def: RoutineDef,
  routine: Routine,
  allRows: RoutineExercise[],
  exercises: Exercise[],
  newId: () => string,
  now: number,
): RoutineUpdatePlan {
  const rows = allRows.filter((r) => r.routineId === routine.id && r.deletedAt === undefined).sort((a, b) => a.order - b.order);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const usable = exercises.filter((e) => e.deletedAt === undefined);
  const keyOf = (r: RoutineExercise): string | undefined => {
    const name = byId.get(r.exerciseId)?.name;
    return name === undefined ? undefined : nameKey(name);
  };

  const changes: string[] = [];
  const writes: Write[] = [];
  const claimed = new Set<string>();
  const kept: RoutineExercise[] = [];

  def.rows.forEach((row, order) => {
    const [name] = row;
    const next = rowPrescription(row);
    const old = rows.find((r) => !claimed.has(r.id) && keyOf(r) === nameKey(name));
    const oldEx = old && byId.get(old.exerciseId);
    if (old && oldEx) {
      claimed.add(old.id);
      kept.push(old);
      const change = describe(oldEx, old, next);
      if (change) changes.push(change);
      if (change || old.order !== order) {
        const { targetLoadKg: _shipped, ...prescription } = next;
        writes.push({ store: 'routineExercises', value: { ...old, ...prescription, order, updatedAt: now } });
      }
      return;
    }
    let ex = usable.find((e) => e.name === name) ?? usable.find((e) => nameKey(e.name) === nameKey(name));
    if (!ex) {
      ex = defaultExercise(name, newId(), now);
      writes.push({ store: 'exercises', value: ex });
    }
    changes.push(`Add ${ex.name}: ${next.plannedSets} × ${range(next)}${ex.tracks.reps ? '' : ' s'}`);
    writes.push({
      store: 'routineExercises',
      value: { id: newId(), updatedAt: now, routineId: routine.id, exerciseId: ex.id, order, notes: '', ...next },
    });
  });

  const retired = new Set((def.removed ?? []).map(nameKey));
  const own: RoutineExercise[] = [];
  for (const r of rows) {
    if (claimed.has(r.id)) continue;
    if (!retired.has(keyOf(r) ?? '')) {
      own.push(r);
      continue;
    }
    changes.push(`Remove ${byId.get(r.exerciseId)?.name}`);
    writes.push({ store: 'routineExercises', value: { ...r, deletedAt: now, updatedAt: now } });
  }

  if (kept.some((r, i) => i > 0 && r.order < (kept[i - 1]?.order ?? 0))) changes.push('Exercise order changes');
  if (changes.length === 0) return { changes, writes: [] };

  own.forEach((r, i) => {
    changes.push(`Keep ${byId.get(r.exerciseId)?.name ?? 'your exercise'} (yours), at the end`);
    const order = def.rows.length + i;
    if (r.order !== order) writes.push({ store: 'routineExercises', value: { ...r, order, updatedAt: now } });
  });
  return { changes, writes };
}
