import type { RawStores } from './validate.ts';

export const SCHEMA_VERSION = 2;

/** MIGRATIONS[n] upgrades stores from schema n to n + 1. Migrations must never delete user data. */
export type Migration = (stores: RawStores) => RawStores;
export const MIGRATIONS: Record<number, Migration> = {
  // v2 adds the optional SetRecord.side; existing sets simply have none.
  1: (stores) => stores,
};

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

export type SchemaStatus = 'fresh' | 'current' | 'upgrade' | 'newer';

/** How the schema version stored on this device compares to the one this build understands. 0 means never recorded. */
export function schemaStatus(stored: number, current: number = SCHEMA_VERSION): SchemaStatus {
  if (stored === 0) return 'fresh';
  if (stored > current) return 'newer';
  return stored < current ? 'upgrade' : 'current';
}
