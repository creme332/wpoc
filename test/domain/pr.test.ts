import assert from 'node:assert/strict';
import { test } from 'node:test';
import { epley, prSummary, sessionPrs, sessionPrsPerSide, setMetrics, type SessionSets } from '../../src/domain/pr.ts';
import { exerciseSeries, movingAverage, volumeKg } from '../../src/domain/stats.ts';
import type { Exercise, SetRecord } from '../../src/domain/types.ts';

const pullUp: Exercise = {
  id: 'e', updatedAt: 0, name: 'Weighted pull-up', archived: false, notes: '',
  tracks: { load: true, reps: true, duration: false }, loadMode: 'added',
  bodyweightRelevant: true, unilateral: false, incrementKg: 1.25,
};
const set = (load: number, reps: number, o: Partial<SetRecord> = {}): SetRecord => ({
  id: Math.random().toString(), updatedAt: 0, workoutExerciseId: 'w', order: 1, externalLoadKg: load,
  reps, setType: 'working', completedAt: 0, ...o,
});
const session = (id: string, t: number, bw: number, sets: SetRecord[]): SessionSets => ({ workoutId: id, startedAt: t, bodyweightKg: bw, sets });

test('epley uses total load and is the load itself at 1 rep', () => {
  assert.equal(epley(100, 1), 100);
  assert.equal(epley(100, 3), 110);
});

test('same added load is worth more total load at higher bodyweight', () => {
  const light = setMetrics(pullUp, 70, set(40, 5));
  const heavy = setMetrics(pullUp, 80, set(40, 5));
  assert.equal(light.total, 110);
  assert.equal(heavy.total, 120);
  assert.ok((heavy.e1rm ?? 0) > (light.e1rm ?? 0));
});

test('+40kg at 70kg bodyweight is not a total-load PR over +35kg at 85kg', () => {
  const prior = [session('a', 1, 85, [set(35, 5)])];
  const prs = sessionPrs(pullUp, prior, session('b', 2, 70, [set(40, 5)]));
  assert.ok(prs.some((p) => p.kind === 'added'));
  assert.ok(!prs.some((p) => p.kind === 'total'));
  assert.ok(!prs.some((p) => p.kind === 'e1rm'));
});

test('no PRs are awarded for the first-ever session', () => {
  assert.deepEqual(sessionPrs(pullUp, [], session('a', 1, 80, [set(40, 5)])), []);
});

test('warm-ups and deleted sets never count', () => {
  const s = prSummary(pullUp, [session('a', 1, 80, [set(100, 5, { setType: 'warmup' }), set(90, 5, { deletedAt: 1 }), set(20, 5)])]);
  assert.equal(s.added, 20);
});

test('assisted: less assistance is better', () => {
  const assisted: Exercise = { ...pullUp, loadMode: 'assisted' };
  const prs = sessionPrs(assisted, [session('a', 1, 80, [set(-30, 5)])], session('b', 2, 80, [set(-20, 5)]));
  assert.ok(prs.find((p) => p.kind === 'added')?.label.startsWith('Lowest assistance 20'));
});

test('rep PR only at the most-used prior loads', () => {
  const prior = [session('a', 1, 80, [set(20, 5), set(20, 5), set(20, 6)])];
  const prs = sessionPrs(pullUp, prior, session('b', 2, 80, [set(20, 8)]));
  assert.ok(prs.some((p) => p.kind === 'reps' && p.value === 8));
});

test('hold PR for timed exercises', () => {
  const lSit: Exercise = { ...pullUp, loadMode: 'none', bodyweightRelevant: false, tracks: { load: false, reps: false, duration: true } };
  const d = (secs: number): SetRecord => set(0, 0, { durationSeconds: secs });
  const prs = sessionPrs(lSit, [session('a', 1, 80, [d(20)])], session('b', 2, 80, [d(30)]));
  assert.deepEqual(prs.map((p) => p.kind), ['hold']);
});

test('series picks the best estimated 1RM per session, in date order', () => {
  const s = exerciseSeries(pullUp, [
    session('b', 2, 80, [set(30, 5)]),
    session('a', 1, 80, [set(20, 5), set(25, 3)]),
  ]);
  assert.equal(s.metric, 'Est. 1RM');
  assert.equal(s.points.length, 2);
  assert.ok(s.points[0]!.t < s.points[1]!.t);
});

test('volume uses total load for bodyweight exercises and skips warm-ups', () => {
  assert.equal(volumeKg(pullUp, 80, [set(10, 5), set(10, 5, { setType: 'warmup' })]), 450);
});

test('moving average over a trailing 7-day window', () => {
  const ma = movingAverage([
    { date: '2026-01-01', kg: 80 },
    { date: '2026-01-02', kg: 82 },
    { date: '2026-01-20', kg: 90 },
  ]);
  assert.equal(ma[1]!.kg, 81);
  assert.equal(ma[2]!.kg, 90);
});

test('unilateral PRs are tracked per side', () => {
  const pistol: Exercise = { ...pullUp, unilateral: true, bodyweightRelevant: false };
  const prior = [session('a', 1, 80, [set(10, 6, { side: 'left' }), set(10, 4, { side: 'right' })])];
  const now = session('b', 2, 80, [set(10, 5, { side: 'left' }), set(10, 5, { side: 'right' })]);
  const labels = sessionPrsPerSide(pistol, prior, now).map((p) => p.label);
  assert.ok(labels.some((l) => l.startsWith('Right:') && l.includes('5 reps')));
  assert.ok(!labels.some((l) => l.startsWith('Left:') && l.includes('reps')));
});
