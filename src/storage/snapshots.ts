import { serializeBackup } from '../format/backup.ts';
import * as db from './db.ts';
import { parseBackup, SCHEMA_VERSION } from '../format/backup.ts';

// Snapshots live in a separate IndexedDB database so a problem in the main one does not take them too.
// They are a safety net for app bugs and bad imports, NOT a backup: clearing site data removes both.
const SNAP_DB = 'workout-snapshots';
const STORE = 'snapshots';
const HANDLES = 'handles';
const KEEP = 7;
const DAY_MS = 86_400_000;

export interface Snapshot {
  id: number;
  reason: string;
  data: string;
}

let snapDb: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
  snapDb ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(SNAP_DB, 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(HANDLES)) d.createObjectStore(HANDLES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open snapshot database'));
  });
  return snapDb;
}

const wrap = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('Snapshot request failed'));
  });

export async function listSnapshots(): Promise<Snapshot[]> {
  const d = await open();
  const all = (await wrap(d.transaction(STORE).objectStore(STORE).getAll())) as Snapshot[];
  return all.sort((a, b) => b.id - a.id);
}

/** `schemaVersion` labels the shape of the stored data; pass the old version when snapshotting before a migration. */
export async function takeSnapshot(reason: string, schemaVersion: number = SCHEMA_VERSION): Promise<void> {
  const data = serializeBackup(await db.readAll(), Date.now(), schemaVersion);
  const d = await open();
  const tx = d.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  store.put({ id: Date.now(), reason, data } satisfies Snapshot);
  const keys = (await wrap(store.getAllKeys())) as number[];
  for (const k of keys.sort((a, b) => b - a).slice(KEEP)) store.delete(k);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Snapshot failed'));
  });
}

/** At most one automatic snapshot per day, taken at app start. */
export async function dailySnapshot(): Promise<void> {
  const [latest] = await listSnapshots();
  if (!latest || Date.now() - latest.id > DAY_MS) await takeSnapshot('daily');
}

export async function restoreSnapshot(id: number): Promise<void> {
  const snap = (await listSnapshots()).find((s) => s.id === id);
  if (!snap) throw new Error('Snapshot not found');
  const stores = parseBackup(snap.data); // validate before touching live data
  await takeSnapshot('before restore');
  await db.replaceAll(stores);
}

/** Remembers the file chosen for viewer mode (File System Access handle) so a refresh is one click. */
export async function saveHandle(handle: unknown): Promise<void> {
  const d = await open();
  await wrap(d.transaction(HANDLES, 'readwrite').objectStore(HANDLES).put(handle, 'viewer'));
}

export async function loadHandle(): Promise<unknown> {
  const d = await open();
  return wrap(d.transaction(HANDLES).objectStore(HANDLES).get('viewer'));
}
