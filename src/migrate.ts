import type { RawStores } from './validate.ts';

export const SCHEMA_VERSION = 1;

/** MIGRATIONS[n] upgrades stores from schema n to n + 1. Migrations must never delete user data. */
export type Migration = (stores: RawStores) => RawStores;
export const MIGRATIONS: Record<number, Migration> = {};

export function migrateStores(
  stores: RawStores,
  from: number,
  to: number = SCHEMA_VERSION,
  migrations: Record<number, Migration> = MIGRATIONS,
): RawStores {
  let current = stores;
  for (let v = from; v < to; v++) {
    const step = migrations[v];
    if (!step) throw new Error(`No migration from schema ${v}`);
    current = step(current);
  }
  return current;
}
