import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boundedDistance, buildIndex, search } from '../../src/domain/search.ts';

const names = ['Pull-up', 'Chin-up', 'Dip', 'Hip thrust', 'Pistol squat', 'Weighted Muscle-up', 'Handstand push-up'];
const idx = buildIndex(names, (n) => n);
const find = (q: string): string[] => search(idx, q);

test('empty query returns everything in order', () => assert.deepEqual(find('  '), names));
test('substring and prefix match', () => assert.deepEqual(find('pull'), ['Pull-up']));
test('typos: substitution, deletion, insertion, swap', () => {
  assert.equal(find('pistel')[0], 'Pistol squat');
  assert.equal(find('pulup')[0], 'Pull-up');
  assert.equal(find('squatt')[0], 'Pistol squat');
  assert.equal(find('muscel')[0], 'Weighted Muscle-up');
  assert.equal(find('wieghted')[0], 'Weighted Muscle-up');
});
test('short tokens are exact', () => assert.deepEqual(find('dip'), ['Dip']));
test('all tokens must match, in any order', () => {
  assert.deepEqual(find('squat pistol'), ['Pistol squat']);
  assert.deepEqual(find('pistol dip'), []);
});
test('exact beats fuzzy', () => assert.equal(find('chin up')[0], 'Chin-up'));
test('bounded distance', () => {
  assert.equal(boundedDistance('abc', 'abc', 2), 0);
  assert.equal(boundedDistance('ab', 'ba', 1), 1);
  assert.ok(boundedDistance('abcdef', 'uvwxyz', 2) > 2);
});
test('large list stays fast', () => {
  const big = buildIndex(Array.from({ length: 5000 }, (_, i) => `exercise number ${i} variation`), (n) => n);
  // Shared CI runners are slow and the first call pays JIT cost: warm up, then
  // take the best of several runs against a generous bound that still catches
  // accidental O(n^2) regressions.
  search(big, 'exersice vairation');
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    search(big, 'exersice vairation');
    best = Math.min(best, performance.now() - t);
  }
  assert.ok(best < 250, `best of 5 took ${best.toFixed(1)}ms`);
});
