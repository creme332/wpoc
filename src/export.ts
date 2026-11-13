import * as db from './db.ts';
import { localDate } from './logic.ts';

export const SCHEMA_VERSION = 1;

export async function buildBackup(): Promise<string> {
  const stores: Record<string, unknown[]> = {};
  for (const name of db.STORE_NAMES) stores[name] = await db.getAll(name);
  return JSON.stringify({ app: 'workout-poc', schemaVersion: SCHEMA_VERSION, exportedAt: Date.now(), stores }, null, 2);
}

/** Shares (Android share sheet) or downloads a dated JSON backup. Returns true if it was handed off. */
export async function exportBackup(): Promise<boolean> {
  const json = await buildBackup();
  const name = `workout-backup-${localDate()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      throw e;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  await db.setMeta('lastBackupAt', Date.now());
  return true;
}
