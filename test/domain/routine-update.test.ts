import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultExercise } from '../../src/domain/defaults.ts';
import type { RoutineDef } from '../../src/domain/defaults.ts';
import { planRoutineUpdate } from '../../src/domain/routine-update.ts';
import type { Exercise, Routine, RoutineExercise, Write } from '../../src/domain/types.ts';

const def: RoutineDef = {
  name: 'Test', version: 2, notes: '', removed: ['Wall sit'],
  rows: [['Pull-up', 3, 5, 8, 10, 180], ['Ring rows', 3, 8, 12, 10, 120], ['Ring face pull', 3, 12, 20, undefined, 60]],
};
const routine: Routine = { id: 'r', updatedAt: 1, name: 'Test', notes: '' };
const pull = defaultExercise('Pull-up', 'pull', 1);
const rows_ = defaultExercise('Ring rows', 'rows', 1);
const wall = defaultExercise('Wall sit', 'wall', 1);
const face = defaultExercise('Ring face pull', 'face', 1);
const mine: Exercise = { ...pull, id: 'mine', name: 'My curl' };
const row = (id: string, exerciseId: string, order: number, extra: Partial<RoutineExercise> = {}): RoutineExercise =>
  ({ id, updatedAt: 1, routineId: 'r', exerciseId, order, notes: '', plannedSets: 2, repMin: 5, repMax: 8, targetRestSeconds: 180, ...extra });
const ringRow = row('b', 'rows', 1, { plannedSets: 3, repMin: 8, repMax: 12, targetRestSeconds: 120 });

const plan = (rows: RoutineExercise[], exercises: Exercise[]) => {
  let n = 0;
  return planRoutineUpdate(def, routine, rows, exercises, () => `new-${n++}`, 99);
};
function apply(rows: RoutineExercise[], exercises: Exercise[], writes: Write[]) {
  const r = new Map(rows.map((x) => [x.id, x]));
  const e = new Map(exercises.map((x) => [x.id, x]));
  for (const w of writes) {
    if (w.store === 'routineExercises') r.set(w.value.id, w.value);
    if (w.store === 'exercises') e.set(w.value.id, w.value);
  }
  return { rows: [...r.values()], exercises: [...e.values()] };
}
const liveRows = (rows: RoutineExercise[]) => rows.filter((x) => x.deletedAt === undefined).sort((a, b) => a.order - b.order);

test('takes shipped sets but keeps load, RPE, superset and notes', () => {
  const custom = { targetLoadKg: 22.5, targetRpe: 8, supersetGroup: 'A', notes: 'slow' };
  const p = plan([row('a', 'pull', 0, custom), ringRow], [pull, rows_, face]);
  assert.ok(p.changes.includes('Pull-up: 2 → 3 sets'));
  const w = p.writes.find((x) => x.store === 'routineExercises' && x.value.id === 'a');
  assert.deepEqual(w?.value, row('a', 'pull', 0, { ...custom, plannedSets: 3, updatedAt: 99 }));
});

test('a load the user cleared stays cleared', () => {
  const p = plan([row('a', 'pull', 0)], [pull]);
  const w = p.writes.find((x) => x.store === 'routineExercises' && x.value.id === 'a');
  assert.ok(w && !('targetLoadKg' in w.value));
});

test('new exercise is created only when missing', () => {
  assert.equal(plan([ringRow], [pull, rows_]).writes.filter((w) => w.store === 'exercises').length, 1);
  const p = plan([ringRow], [pull, rows_, face]);
  assert.equal(p.writes.filter((w) => w.store === 'exercises').length, 0);
  assert.ok(p.writes.some((w) => w.store === 'routineExercises' && w.value.exerciseId === 'face'));
  assert.ok(p.changes.includes('Add Ring face pull: 3 × 12–20'));
});

test('retired exercise is soft deleted; own exercise is kept at the end; second run is a no-op', () => {
  const rows = [row('m', 'mine', 0), row('a', 'pull', 1), row('b', 'rows', 2), row('w', 'wall', 3)];
  const exercises = [pull, rows_, wall, mine];
  const p = plan(rows, exercises);
  assert.ok(p.changes.includes('Remove Wall sit'));
  assert.ok(p.changes.some((c) => c.startsWith('Keep My curl')));
  const after = apply(rows, exercises, p.writes);
  assert.equal(after.rows.find((x) => x.id === 'w')?.deletedAt, 99);
  const live = liveRows(after.rows);
  assert.deepEqual(live.map((x) => x.order), [0, 1, 2, 3]);
  assert.equal(live[3]?.id, 'm');
  assert.deepEqual(plan(after.rows, after.exercises), { changes: [], writes: [] });
});

test('matches early "Weighted ..." names instead of duplicating', () => {
  const p = plan([row('a', 'pull', 0), ringRow], [{ ...pull, name: 'Weighted pull-up' }, rows_, face]);
  assert.ok(p.changes.includes('Weighted pull-up: 2 → 3 sets'));
  assert.equal(p.writes.filter((w) => w.store === 'exercises').length, 0);
  assert.ok(!p.changes.some((c) => c.startsWith('Add Pull-up')));
});

test('order change is reported; other routines and deleted rows are ignored', () => {
  const cur = [
    row('b', 'rows', 0, { plannedSets: 3, repMin: 8, repMax: 12, targetRestSeconds: 120 }),
    row('a', 'pull', 1, { plannedSets: 3 }),
    row('f', 'face', 2, { plannedSets: 3, repMin: 12, repMax: 20, targetRestSeconds: 60 }),
    row('x', 'wall', 3, { routineId: 'other' }),
    row('y', 'wall', 3, { deletedAt: 5 }),
  ];
  const p = plan(cur, [pull, rows_, face, wall]);
  assert.deepEqual(p.changes, ['Exercise order changes']);
  assert.deepEqual(p.writes.map((w) => 'id' in w.value && w.value.id).sort(), ['a', 'b']);
});
