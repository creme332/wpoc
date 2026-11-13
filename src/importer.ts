import { BackupError, MAX_BACKUP_BYTES, parseBackup } from './backup.ts';
import * as db from './db.ts';
import { mergeStores } from './merge.ts';
import { takeSnapshot } from './snapshots.ts';
import type { Stores } from './types.ts';

export type ImportMode = 'merge' | 'replace';
export interface ImportReport {
  mode: ImportMode;
  added: number;
  updated: number;
  skipped: number;
}

export async function readBackupFile(file: File): Promise<Stores> {
  if (file.size > MAX_BACKUP_BYTES) throw new BackupError('File is too large to be a backup');
  return parseBackup(await file.text());
}

const countRecords = (s: Stores): number => Object.values(s).reduce((n, rows) => n + rows.length, 0);

/** Validated stores in, snapshot first, then merge or replace atomically. */
export async function applyImport(incoming: Stores, mode: ImportMode): Promise<ImportReport> {
  await takeSnapshot(`before ${mode} import`);
  if (mode === 'replace') {
    await db.replaceAll(incoming);
    const latest = [...incoming.bodyweight].filter((b) => b.deletedAt === undefined).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (latest) await db.setMeta('bodyweightKg', latest.kg);
    return { mode, added: countRecords(incoming), updated: 0, skipped: 0 };
  }
  const result = mergeStores(await db.readAll(), incoming);
  await db.putMany(result.writes);
  return { mode, added: result.added, updated: result.updated, skipped: result.skipped };
}
