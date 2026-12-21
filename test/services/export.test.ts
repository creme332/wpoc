import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { deliverFile } from '../../src/services/export.ts';

let downloads: string[] = [];
let share: () => Promise<void>;

const stub = (name: string, value: unknown): void => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};
const originals = ['matchMedia', 'navigator', 'document'].map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)] as const);

beforeEach(() => {
  downloads = [];
  mock.timers.enable({ apis: ['setTimeout'] });
  stub('matchMedia', () => ({ matches: true }));
  stub('navigator', { canShare: () => true, share: () => share() });
  stub('document', {
    createElement: () => {
      const a = { href: '', download: '', click: () => { downloads.push(a.download); } };
      return a;
    },
  });
});
afterEach(() => {
  mock.timers.runAll();
  mock.timers.reset();
  for (const [n, d] of originals) {
    if (d) Object.defineProperty(globalThis, n, d);
    else Reflect.deleteProperty(globalThis, n);
  }
});

const deliver = (): Promise<boolean> => deliverFile('b.json', 'application/json', '{}');

test('a successful share does not also download', async () => {
  share = () => Promise.resolve();
  assert.equal(await deliver(), true);
  assert.deepEqual(downloads, []);
});

test('a refused share falls back to a download', async () => {
  share = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  assert.equal(await deliver(), true);
  assert.deepEqual(downloads, ['b.json']);
});

test('cancelling the share sheet reports false and does not download', async () => {
  share = () => Promise.reject(new DOMException('Share canceled', 'AbortError'));
  assert.equal(await deliver(), false);
  assert.deepEqual(downloads, []);
});
