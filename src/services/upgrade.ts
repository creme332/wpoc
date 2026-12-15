import * as db from '../storage/db.ts';
import { migrateStores, SCHEMA_VERSION, schemaStatus } from '../format/migrate.ts';
import { takeSnapshot } from '../storage/snapshots.ts';
import { validateStores } from '../format/validate.ts';

export type SchemaCheck = 'ok' | 'newer';

/**
 * Brings the live database up to SCHEMA_VERSION before anything reads it.
 * Returns 'newer' (and touches nothing) when the data was written by a newer build.
 * Upgrade order: snapshot the old data, migrate + validate in memory, then replace the stores and stamp the
 * new version in one transaction, so a failure at any point leaves the original data intact.
 */
export async function ensureSchema(): Promise<SchemaCheck> {
  const stored = await db.getMeta<number>('schemaVersion', 0);
  const status = schemaStatus(stored);
  if (status === 'newer') return 'newer';
  if (status === 'fresh') {
    await db.setMeta('schemaVersion', SCHEMA_VERSION);
    return 'ok';
  }
  if (status === 'upgrade') {
    await takeSnapshot(`before migration to schema ${SCHEMA_VERSION}`, stored);
    const raw = await db.readAll();
    const migrated = validateStores(migrateStores({ ...raw }, stored));
    await db.replaceAll(migrated, SCHEMA_VERSION);
  }
  return 'ok';
}
