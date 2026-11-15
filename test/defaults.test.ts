import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDefaults } from '../src/defaults.ts';

let n = 0;
const d = buildDefaults(() => `id-${n++}`, 1);

test('four routines with unique ids', () => {
  assert.deepEqual(d.routines.map((r) => r.name), ['Back + Triceps', 'Abs', 'Leg', 'Chest + Biceps + Shoulders']);
  const ids = [...d.exercises, ...d.routines, ...d.routineExercises].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('exercise names are unique and jump rope is a shared duration-only warm-up', () => {
  const names = d.exercises.map((e) => e.name);
  assert.equal(new Set(names).size, names.length);
  const rope = d.exercises.find((e) => e.name === 'Jump rope');
  assert.ok(rope);
  assert.deepEqual(rope.tracks, { load: false, reps: false, duration: true });
  for (const r of d.routines) {
    const first = d.routineExercises.filter((x) => x.routineId === r.id).sort((a, b) => a.order - b.order)[0];
    assert.equal(first?.exerciseId, rope.id);
  }
});

test('routine exercises reference real records, have sequential order and sane ranges', () => {
  const exIds = new Set(d.exercises.map((e) => e.id));
  for (const r of d.routines) {
    const rows = d.routineExercises.filter((x) => x.routineId === r.id).sort((a, b) => a.order - b.order);
    assert.deepEqual(rows.map((x) => x.order), rows.map((_, i) => i));
    for (const x of rows) {
      assert.ok(exIds.has(x.exerciseId));
      assert.ok((x.plannedSets ?? 0) > 0);
      assert.ok((x.repMin ?? 0) <= (x.repMax ?? 0));
    }
  }
});

test('modelling: assisted, unilateral, weighted wall sit', () => {
  const by = (name: string) => d.exercises.find((e) => e.name === name);
  assert.equal(by('Reverse Nordic curl (band-assisted)')?.loadMode, 'assisted');
  assert.equal(by('Pistol squat')?.unilateral, true);
  assert.deepEqual(by('Weighted wall sit')?.tracks, { load: true, reps: false, duration: true });
});
