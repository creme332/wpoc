import type { StoreName, Stores } from './types.ts';
import { STORE_NAMES } from './types.ts';

export type StoreMap = { [S in StoreName]: Stores[S][number] };
export type Write = { [S in StoreName]: { store: S; value: StoreMap[S] } }[StoreName];
export { STORE_NAMES };
export type { StoreName };

const DB_NAME = 'workout';
const DB_VERSION = 1;
const INDEXES: Partial<Record<StoreName, string[]>> = {
  routineExercises: ['routineId'],
  workouts: ['status'],
  workoutExercises: ['workoutId', 'exerciseId'],
  sets: ['workoutExerciseId'],
};

let dbPromise: Promise<IDBDatabase> | undefined;

export function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORE_NAMES) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : 'id' });
        for (const field of INDEXES[name] ?? []) store.createIndex(field, field);
      }
    };
    req.onsuccess = () => {
      const conn = req.result;
      // Another tab/build wants to upgrade: release the connection so it is not blocked.
      conn.onversionchange = () => {
        conn.close();
        dbPromise = undefined;
        window.dispatchEvent(new Event('db-superseded'));
      };
      resolve(conn);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not open database'));
  });
  return dbPromise;
}

// Viewer mode: reads come from a backup held in memory and every write is refused.
let viewer: Stores | null = null;
export const setViewer = (stores: Stores | null): void => {
  viewer = stores;
};
export const inViewer = (): boolean => viewer !== null;
const readOnly = (): never => {
  throw new Error('Read-only: you are viewing a backup');
};

const wrap = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('Database request failed'));
  });

const txDone = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Database transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Database transaction aborted'));
  });

const keyOf = (store: StoreName, rec: unknown): string =>
  String((rec as Record<string, unknown>)[store === 'meta' ? 'key' : 'id']);

export async function get<S extends StoreName>(store: S, id: string): Promise<StoreMap[S] | undefined> {
  if (viewer) return (viewer[store] as StoreMap[S][]).find((r) => keyOf(store, r) === id);
  const db = await open();
  return (await wrap(db.transaction(store).objectStore(store).get(id))) as StoreMap[S] | undefined;
}

export async function getAll<S extends StoreName>(store: S): Promise<StoreMap[S][]> {
  if (viewer) return [...(viewer[store] as StoreMap[S][])];
  const db = await open();
  return (await wrap(db.transaction(store).objectStore(store).getAll())) as StoreMap[S][];
}

export async function getByIndex<S extends StoreName>(
  store: S,
  field: string,
  value: IDBValidKey,
): Promise<StoreMap[S][]> {
  if (viewer) return (viewer[store] as StoreMap[S][]).filter((r) => (r as unknown as Record<string, unknown>)[field] === value);
  const db = await open();
  return (await wrap(db.transaction(store).objectStore(store).index(field).getAll(value))) as StoreMap[S][];
}

/** Writes several records (possibly across stores) in one atomic transaction. */
export async function putMany(writes: Write[]): Promise<void> {
  if (viewer) return readOnly();
  if (writes.length === 0) return;
  const db = await open();
  const names = [...new Set(writes.map((w) => w.store))];
  const tx = db.transaction(names, 'readwrite');
  for (const w of writes) tx.objectStore(w.store).put(w.value);
  await txDone(tx);
}

export const put = <S extends StoreName>(store: S, value: StoreMap[S]): Promise<void> =>
  putMany([{ store, value } as Write]);

/** Atomically replaces the content of every data store (meta is left alone, except an optional schemaVersion stamp in the same transaction). */
export async function replaceAll(stores: Stores, schemaVersion?: number): Promise<void> {
  if (viewer) return readOnly();
  const db = await open();
  const names = STORE_NAMES.filter((n) => n !== 'meta');
  const tx = db.transaction(schemaVersion === undefined ? names : [...names, 'meta'], 'readwrite');
  if (schemaVersion !== undefined) tx.objectStore('meta').put({ key: 'schemaVersion', value: schemaVersion });
  for (const name of names) {
    const store = tx.objectStore(name);
    store.clear();
    for (const rec of stores[name]) store.put(rec);
  }
  await txDone(tx);
}

export async function readAll(): Promise<Stores> {
  const out = {} as Record<string, unknown[]>;
  for (const name of STORE_NAMES) out[name] = await getAll(name);
  return out as unknown as Stores;
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const rec = await get('meta', key);
  return rec === undefined ? fallback : (rec.value as T);
}

export const setMeta = (key: string, value: unknown): Promise<void> => put('meta', { key, value });

/** randomUUID() is secure-context only (not available on http://<lan-ip>), so fall back to getRandomValues(). */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40; // version 4
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80; // variant
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Stamp a record as modified now. */
export const touch = <T extends { updatedAt: number }>(v: T): T => ({ ...v, updatedAt: Date.now() });
