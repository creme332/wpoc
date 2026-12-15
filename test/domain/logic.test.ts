import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmtSet, suggestDraft, totalLoadKg } from '../../src/domain/logic.ts';
import type { Exercise, SetRecord, WorkoutExercise } from '../../src/domain/types.ts';
import { displayLoad, fmtClock, roundKg } from '../../src/domain/units.ts';

const ex: Exercise = {
  id: 'e', updatedAt: 0, name: 'Weighted pull-up', archived: false, notes: '',
  tracks: { load: true, reps: true, duration: false }, loadMode: 'added',
  bodyweightRelevant: true, unilateral: false, incrementKg: 1.25,
};
const we: WorkoutExercise = {
  id: 'w', updatedAt: 0, workoutId: 'x', exerciseId: 'e', exerciseName: 'Weighted pull-up', order: 0, notes: '',
  plannedSets: 4, repMin: 5, repMax: 6, targetLoadKg: 10,
};
const set = (o: Partial<SetRecord>): SetRecord => ({
  id: 's', updatedAt: 0, workoutExerciseId: 'w', order: 1, externalLoadKg: 0, setType: 'working', completedAt: 0, ...o,
});

test('kg rounding', () => {
  assert.equal(roundKg(20.1234567), 20.123);
  assert.equal(displayLoad(12.5), 12.5);
  assert.equal(displayLoad(12.54), 12.5);
});

test('total load uses bodyweight only when relevant', () => {
  assert.equal(totalLoadKg(ex, 70, 40), 110);
  assert.equal(totalLoadKg(ex, 80, 40), 120);
  assert.equal(totalLoadKg({ bodyweightRelevant: false }, 80, 40), 40);
  assert.equal(totalLoadKg(ex, 80, -20), 60); // assisted
});

test('draft: last working set of this workout wins, then previous session, then prescription', () => {
  const logged = [set({ externalLoadKg: 12.5, reps: 6 }), set({ externalLoadKg: 5, reps: 8, setType: 'warmup' })];
  assert.deepEqual(suggestDraft(ex, we, logged, []), { load: 12.5, reps: 6, dur: 30, warmup: false });
  const prev = [[set({ externalLoadKg: 15, reps: 5 })]];
  assert.equal(suggestDraft(ex, we, [], prev).load, 15);
  assert.deepEqual(suggestDraft(ex, we, [], []), { load: 10, reps: 5, dur: 30, warmup: false });
});

test('draft shows assistance as a positive number', () => {
  const d = suggestDraft(ex, we, [set({ externalLoadKg: -20, reps: 5 })], []);
  assert.equal(d.load, 20);
});

test('set formatting', () => {
  assert.equal(fmtSet(ex, set({ externalLoadKg: 10, reps: 6 })), '+10kg × 6');
  assert.equal(fmtSet(ex, set({ externalLoadKg: 0, reps: 8 })), 'BW × 8');
  assert.equal(fmtSet({ ...ex, loadMode: 'assisted' }, set({ externalLoadKg: -20, reps: 5 })), '-20kg assist × 5');
});

test('clock formatting', () => {
  assert.equal(fmtClock(65), '1:05');
  assert.equal(fmtClock(3725), '1:02:05');
});

test('uuid falls back when crypto.randomUUID is unavailable (insecure http origins)', async () => {
  const { uuid } = await import('../../src/storage/db.ts');
  const original = crypto.randomUUID;
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    const ids = new Set(Array.from({ length: 50 }, () => uuid()));
    assert.equal(ids.size, 50);
    for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
  }
});

test('exerciseGroup derives library group', async () => {
  const { exerciseGroup } = await import('../../src/domain/logic.ts');
  assert.equal(exerciseGroup(ex), 'Weighted');
  assert.equal(exerciseGroup({ ...ex, archived: true }), 'Archived');
  assert.equal(exerciseGroup({ ...ex, loadMode: 'assisted' }), 'Assisted');
  assert.equal(exerciseGroup({ ...ex, loadMode: 'none', tracks: { load: false, reps: true, duration: false } }), 'Bodyweight');
  assert.equal(exerciseGroup({ ...ex, loadMode: 'none', tracks: { load: false, reps: false, duration: true } }), 'Timed');
});

test('unilateral draft alternates sides and pre-fills each side from its own history', () => {
  const uni: Exercise = { ...ex, unilateral: true };
  const prev = [[set({ externalLoadKg: 10, reps: 6, side: 'left' }), set({ externalLoadKg: 10, reps: 4, side: 'right' })]];
  assert.deepEqual(suggestDraft(uni, we, [], prev), { load: 10, reps: 6, dur: 30, warmup: false, side: 'left' });
  assert.equal(suggestDraft(uni, we, [], prev, 'right').reps, 4);
  const logged = [set({ externalLoadKg: 12.5, reps: 5, side: 'left' })];
  const next = suggestDraft(uni, we, logged, prev);
  assert.equal(next.side, 'right');
  assert.equal(next.reps, 4); // right side's last session, not the left set just logged
  assert.equal(suggestDraft(uni, we, logged, prev, 'left').load, 12.5);
  assert.equal(suggestDraft(ex, we, [], prev).side, undefined);
});

test('fmtSet marks the side', () => {
  assert.equal(fmtSet(ex, set({ externalLoadKg: 10, reps: 5, side: 'right' })), '+10kg × 5 R');
});
