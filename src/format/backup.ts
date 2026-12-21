import { migrateStores, SCHEMA_VERSION } from './migrate.ts';
import type { Stores } from '../domain/types.ts';
import { STORE_NAMES } from '../domain/types.ts';
import { BackupError, META_KEYS, type RawStores, validateStores } from './validate.ts';

export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
export { BackupError, SCHEMA_VERSION };

/** Lossless JSON of every store. Only whitelisted meta keys are exported. */
export function serializeBackup(stores: Stores, exportedAt: number, schemaVersion: number = SCHEMA_VERSION): string {
  const meta = stores.meta.filter((m) => (META_KEYS as readonly string[]).includes(m.key));
  return JSON.stringify(
    { app: 'workout-poc', schemaVersion, exportedAt, stores: { ...stores, meta } },
    null,
    2,
  );
}

/** Parses and fully validates a backup file. Never returns partially valid data. */
export function parseBackup(text: string): Stores {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('File is too large to be a backup');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('Not valid JSON');
  }
  if (typeof data !== 'object' || data === null) throw new BackupError('Not a backup file');
  const env = data as Record<string, unknown>;
  if (env['app'] !== 'workout-poc') throw new BackupError('Not a workout backup');
  const version = env['schemaVersion'];
  if (!Number.isInteger(version) || (version as number) < 1) throw new BackupError('Missing schema version');
  if ((version as number) > SCHEMA_VERSION) {
    throw new BackupError(`Backup is from a newer app version (schema ${String(version)}); update the app first`);
  }
  const raw = env['stores'];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new BackupError('Backup has no stores');
  const stores: RawStores = {};
  for (const name of STORE_NAMES) {
    const rows = (raw as Record<string, unknown>)[name];
    if (rows !== undefined) stores[name] = rows as unknown[];
  }
  return validateStores(migrateStores(stores, version as number));
}
