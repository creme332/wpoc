import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackupError, parseBackup, serializeBackup } from '../../src/format/backup.ts';
import { bodyweightCsv, setsCsv } from '../../src/format/csv.ts';
import { mergeStores } from '../../src/format/merge.ts';
import { migrateStores, schemaStatus } from '../../src/format/migrate.ts';
import type { Stores } from '../../src/domain/types.ts';

const base = { updatedAt: 1000 };
function sample(): Stores {
  return {
    exercises: [{ id: 'e1', ...base, name: 'Weighted pull-up', archived: false, notes: '', tracks: { load: true, reps: true, duration: false }, loadMode: 'added', bodyweightRelevant: true, unilateral: false, incrementKg: 1.25 }],
    routines: [{ id: 'r1', ...base, name: 'Pull', notes: '' }],
    routineExercises: [{ id: 're1', ...base, routineId: 'r1', exerciseId: 'e1', order: 0, notes: '', plannedSets: 4, repMin: 5, repMax: 6 }],
    workouts: [{ id: 'w1', ...base, status: 'completed', routineId: 'r1', startedAt: 1_700_000_000_000, completedAt: 1_700_003_600_000, bodyweightKg: 80, notes: '' }],
    workoutExercises: [{ id: 'we1', ...base, workoutId: 'w1', exerciseId: 'e1', exerciseName: '=cmd|calc', order: 0, notes: '' }],
    sets: [{ id: 's1', ...base, workoutExerciseId: 'we1', order: 1, externalLoadKg: 10, reps: 6, setType: 'working', completedAt: 1_700_000_100_000, note: 'felt, "good"' }],
    bodyweight: [{ id: '2026-01-01', ...base, date: '2026-01-01', kg: 80 }],
    meta: [{ key: 'bodyweightKg', value: 80 }, { key: 'viewerHandle', value: 1 }],
  };
}

test('export then import round-trips (non-whitelisted meta is dropped)', () => {
  const stores = sample();
  const parsed = parseBackup(serializeBackup(stores, 1));
  assert.deepEqual({ ...parsed, meta: [] }, { ...stores, meta: [] });
  assert.deepEqual(parsed.meta, [{ key: 'bodyweightKg', value: 80 }]);
});

test('rejects malformed, wrong-app, wrong-version and invalid data', () => {
  const ok = JSON.parse(serializeBackup(sample(), 1));
  const bad = (mutate: (b: Record<string, any>) => void): string => {
    const b = structuredClone(ok); mutate(b); return JSON.stringify(b);
  };
  assert.throws(() => parseBackup('{nope'), BackupError);
  assert.throws(() => parseBackup('[]'), BackupError);
  assert.throws(() => parseBackup(bad((b) => { b.app = 'other'; })), /Not a workout backup/);
  assert.throws(() => parseBackup(bad((b) => { b.schemaVersion = 99; })), /newer app version/);
  assert.throws(() => parseBackup(bad((b) => { b.schemaVersion = 'x'; })), /schema version/);
  assert.throws(() => parseBackup(bad((b) => { b.stores.sets[0].reps = -5; })), /sets\[0\]\.reps/);
  assert.throws(() => parseBackup(bad((b) => { b.stores.sets[0].setType = 'evil'; })), /setType/);
  assert.throws(() => parseBackup(bad((b) => { delete b.stores.workouts[0].status; })), /missing/);
  assert.throws(() => parseBackup(bad((b) => { b.stores.exercises.push(b.stores.exercises[0]); })), /duplicate/);
  assert.throws(() => parseBackup('x'.repeat(26 * 1024 * 1024)), /too large/);
});

test('merge is last-writer-wins, never duplicates, ties keep local', () => {
  const local = sample();
  const incoming = sample();
  incoming.sets[0]!.reps = 8;
  incoming.sets[0]!.updatedAt = 2000; // newer: wins
  incoming.exercises[0]!.name = 'Changed'; // same updatedAt: local kept
  incoming.sets.push({ ...incoming.sets[0]!, id: 's2', updatedAt: 500 }); // new record
  const r = mergeStores(local, incoming);
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.ok(r.skipped >= 1);
  assert.ok(!r.writes.some((w) => w.store === 'exercises'));
  assert.ok(!r.writes.some((w) => w.store === 'meta'));
});

test('a newer soft delete wins the merge', () => {
  const local = sample();
  const incoming = sample();
  incoming.sets[0] = { ...incoming.sets[0]!, deletedAt: 3000, updatedAt: 3000 };
  const r = mergeStores(local, incoming);
  assert.equal(r.writes.length, 1);
});

test('migrations run in order and a missing step is an error', () => {
  const steps = {
    1: (s: Record<string, unknown[]>) => ({ ...s, a: [1] }),
    2: (s: Record<string, unknown[]>) => ({ ...s, b: [2] }),
  };
  assert.deepEqual(migrateStores({}, 1, 3, steps), { a: [1], b: [2] });
  assert.throws(() => migrateStores({}, 1, 3, { 1: (s) => s }), /No migration from schema 2/);
});

test('sets CSV joins bodyweight and total load, quotes cells and neutralises formulas', () => {
  const csv = setsCsv(sample()).trim().split('\n');
  assert.equal(csv.length, 2);
  const line = csv[1]!;
  assert.ok(line.includes(",10,80,90,6,"), line); // external 10, bodyweight 80, total 90, reps 6
  assert.ok(line.includes("'=cmd|calc"), line);
  assert.ok(line.includes('"felt, ""good"""'), line);
  assert.equal(bodyweightCsv(sample()).trim(), 'date,bodyweight_kg\n2026-01-01,80');
});

test('schemaStatus classifies stored versions', () => {
  assert.equal(schemaStatus(0, 2), 'fresh');
  assert.equal(schemaStatus(1, 2), 'upgrade');
  assert.equal(schemaStatus(2, 2), 'current');
  assert.equal(schemaStatus(3, 2), 'newer');
});

test('serializeBackup can label data with an older schema version', () => {
  assert.equal(JSON.parse(serializeBackup(sample(), 1, 1)).schemaVersion, 1);
});

test('a v1 backup passes through a v1 -> v2 migration and validates', () => {
  const steps = { 1: (s: Record<string, unknown[]>) => ({ ...s, exercises: s['exercises']!.map((e) => ({ ...(e as object), notes: 'migrated' })) }) };
  const migrated = migrateStores({ ...sample() } as unknown as Record<string, unknown[]>, 1, 2, steps);
  assert.equal((migrated['exercises']![0] as { notes: string }).notes, 'migrated');
});
