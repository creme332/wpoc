import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDefaults, defaultExercise, DEFAULT_ROUTINE_NAMES, LEGACY_SEEDED, ROUTINES } from '../../src/domain/defaults.ts';

let n = 0;
const d = buildDefaults(() => `id-${n++}`, 1);

test('five routines with unique ids', () => {
  assert.deepEqual(d.routines.map((r) => r.name), ['Back + Triceps', 'Abs', 'Leg', 'Chest + Biceps + Shoulders', 'Flexibility']);
  const ids = [...d.exercises, ...d.routines, ...d.routineExercises].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('exercise names are unique and jump rope is a shared duration-only warm-up', () => {
  const names = d.exercises.map((e) => e.name);
  assert.equal(new Set(names).size, names.length);
  const rope = d.exercises.find((e) => e.name === 'Jump rope');
  assert.ok(rope);
  assert.deepEqual(rope.tracks, { load: false, reps: false, duration: true });
  for (const r of d.routines.filter((x) => x.name !== 'Flexibility')) {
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

test('modelling: assisted, unilateral, wall sit', () => {
  const by = (name: string) => d.exercises.find((e) => e.name === name);
  assert.equal(by('Reverse Nordic curl (band-assisted)')?.loadMode, 'assisted');
  assert.equal(by('Pistol squat')?.unilateral, true);
  assert.equal(by('Front split')?.unilateral, true);
  assert.deepEqual(by('Middle split')?.tracks, { load: false, reps: false, duration: true });
  assert.deepEqual(by('Skin the cat')?.tracks, { load: false, reps: true, duration: true });
  assert.deepEqual(defaultExercise('Wall sit', 'w', 1).tracks, { load: true, reps: false, duration: true });
});

test('top-up: legacy installs only get Flexibility, reusing existing exercises', () => {
  const existing = d.exercises.filter((e) => e.name === 'Front split');
  let m = 0;
  const t = buildDefaults(() => `top-${m++}`, 2, { existing, skipRoutines: LEGACY_SEEDED });
  assert.deepEqual(t.routines.map((r) => r.name), ['Flexibility']);
  assert.ok(!t.exercises.some((e) => e.name === 'Front split'));
  assert.ok(t.routineExercises.some((x) => x.exerciseId === existing[0]?.id));
  const ids = [...t.exercises, ...t.routines, ...t.routineExercises].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('top-up: nothing when everything was offered', () => {
  const t = buildDefaults(() => 'x', 2, { skipRoutines: DEFAULT_ROUTINE_NAMES });
  assert.equal(t.routines.length + t.exercises.length + t.routineExercises.length, 0);
});

test('retired exercises are not in the routine that retired them', () => {
  for (const r of ROUTINES) {
    const names = r.rows.map(([name]) => name);
    for (const name of r.removed ?? []) assert.ok(!names.includes(name), `${r.name}: ${name}`);
  }
  const leg = ROUTINES.find((r) => r.name === 'Leg');
  assert.ok(leg?.rows.some(([name]) => name === 'Single-leg RDL'));
  assert.equal(d.exercises.find((e) => e.name === 'Single-leg RDL')?.unilateral, true);
});
