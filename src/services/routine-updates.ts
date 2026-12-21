import * as db from '../storage/db.ts';
import { takeSnapshot } from '../storage/snapshots.ts';
import { ROUTINES } from '../domain/defaults.ts';
import { planRoutineUpdate } from '../domain/routine-update.ts';
import type { RoutineUpdatePlan } from '../domain/routine-update.ts';

export interface RoutineUpdate extends RoutineUpdatePlan {
  name: string;
  version: number;
}

type Versions = Record<string, number>;
const KEY = 'routineVersions';
const handledVersions = (): Promise<Versions> => db.getMeta<Versions>(KEY, {});

async function planAll(): Promise<RoutineUpdate[]> {
  const handled = await handledVersions();
  const newer = ROUTINES.filter((d) => d.version > (handled[d.name] ?? 1));
  if (newer.length === 0) return [];
  const [routines, rows, exercises] = await Promise.all([db.getAll('routines'), db.getAll('routineExercises'), db.getAll('exercises')]);
  return newer.flatMap((def) => {
    const routine = routines.find((r) => r.deletedAt === undefined && r.name === def.name);
    if (!routine) return [];
    return [{ name: def.name, version: def.version, ...planRoutineUpdate(def, routine, rows, exercises, db.uuid, Date.now()) }];
  });
}

/** Built-in routines on this device with a newer shipped version that was neither applied nor declined. */
export async function pendingRoutineUpdates(): Promise<RoutineUpdate[]> {
  if (db.inViewer()) return [];
  const plans = await planAll();
  const current = plans.filter((p) => p.changes.length === 0);
  if (current.length > 0) {
    await db.setMeta(KEY, { ...(await handledVersions()), ...Object.fromEntries(current.map((p) => [p.name, p.version])) });
  }
  return plans.filter((p) => p.changes.length > 0);
}

export async function applyRoutineUpdate(name: string): Promise<void> {
  const plan = (await planAll()).find((p) => p.name === name);
  if (!plan) return;
  await takeSnapshot('before routine update');
  const versions = { ...(await handledVersions()), [name]: plan.version };
  await db.putMany([...plan.writes, { store: 'meta', value: { key: KEY, value: versions } }]);
}

export async function dismissRoutineUpdate({ name, version }: RoutineUpdate): Promise<void> {
  await db.setMeta(KEY, { ...(await handledVersions()), [name]: version });
}
