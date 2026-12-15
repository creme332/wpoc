import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monthGrid } from '../../src/domain/calendar.ts';

test('grid is Monday-first whole weeks', () => {
  const g = monthGrid(2026, 11, []); // Dec 2026 starts on Tuesday
  assert.ok(g.every((w) => w.length === 7));
  assert.equal(g[0]?.[0]?.date, '2026-11-30');
  assert.equal(g[0]?.[0]?.inMonth, false);
  assert.equal(g[0]?.[1]?.date, '2026-12-01');
  assert.equal(g.at(-1)?.at(-1)?.date, '2027-01-03');
});

test('workouts bucket by local day, including late night', () => {
  const late = new Date(2026, 11, 15, 23, 50).getTime();
  const early = new Date(2026, 11, 16, 0, 10).getTime();
  const flat = monthGrid(2026, 11, [{ id: 'a', startedAt: late }, { id: 'b', startedAt: early }, { id: 'c', startedAt: late + 1 }]).flat();
  assert.deepEqual(flat.find((c) => c.date === '2026-12-15')?.ids, ['a', 'c']);
  assert.deepEqual(flat.find((c) => c.date === '2026-12-16')?.ids, ['b']);
});

test('month with exactly four weeks', () => {
  assert.equal(monthGrid(2027, 1, []).length, 4); // Feb 2027 starts Monday, 28 days
});
