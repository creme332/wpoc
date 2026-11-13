import type {
  BodyweightEntry,
  Exercise,
  MetaRecord,
  Routine,
  RoutineExercise,
  SetRecord,
  Workout,
  WorkoutExercise,
} from './types.ts';

export interface StoreMap {
  exercises: Exercise;
  routines: Routine;
  routineExercises: RoutineExercise;
  workouts: Workout;
  workoutExercises: WorkoutExercise;
  sets: SetRecord;
  bodyweight: BodyweightEntry;
  meta: MetaRecord;
}
export type StoreName = keyof StoreMap;
export type Write = { [S in StoreName]: { store: S; value: StoreMap[S] } }[StoreName];

const DB_NAME = 'workout';
const DB_VERSION = 1;
const INDEXES: Partial<Record<StoreName, string[]>> = {
  routineExercises: ['routineId'],
  workouts: ['status'],
  workoutExercises: ['workoutId', 'exerciseId'],
  sets: ['workoutExerciseId'],
};
export const STORE_NAMES: StoreName[] = [
  'exercises',
  'routines',
  'routineExercises',
  'workouts',
  'workoutExercises',
  'sets',
  'bodyweight',
  'meta',
];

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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open database'));
  });
  return dbPromise;
}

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

export async function get<S extends StoreName>(store: S, id: string): Promise<StoreMap[S] | undefined> {
  const db = await open();
  return (await wrap(db.transaction(store).objectStore(store).get(id))) as StoreMap[S] | undefined;
}

export async function getAll<S extends StoreName>(store: S): Promise<StoreMap[S][]> {
  const db = await open();
  return (await wrap(db.transaction(store).objectStore(store).getAll())) as StoreMap[S][];
}

export async function getByIndex<S extends StoreName>(
  store: S,
  field: string,
  value: IDBValidKey,
): Promise<StoreMap[S][]> {
  const db = await open();
  return (await wrap(db.transaction(store).objectStore(store).index(field).getAll(value))) as StoreMap[S][];
}

/** Writes several records (possibly across stores) in one atomic transaction. */
export async function putMany(writes: Write[]): Promise<void> {
  if (writes.length === 0) return;
  const db = await open();
  const names = [...new Set(writes.map((w) => w.store))];
  const tx = db.transaction(names, 'readwrite');
  for (const w of writes) tx.objectStore(w.store).put(w.value);
  await txDone(tx);
}

export const put = <S extends StoreName>(store: S, value: StoreMap[S]): Promise<void> =>
  putMany([{ store, value } as Write]);

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const rec = await get('meta', key);
  return rec === undefined ? fallback : (rec.value as T);
}

export const setMeta = (key: string, value: unknown): Promise<void> => put('meta', { key, value });

export const uuid = (): string => crypto.randomUUID();

/** Stamp a record as modified now. */
export const touch = <T extends { updatedAt: number }>(v: T): T => ({ ...v, updatedAt: Date.now() });
