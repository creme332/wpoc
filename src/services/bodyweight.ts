import * as db from '../storage/db.ts';
import { localDate } from '../domain/logic.ts';
import { live } from './sessions.ts';
import { roundKg } from '../domain/units.ts';

export const validKg = (v: number): boolean => Number.isFinite(v) && v >= 20 && v <= 500;

async function syncLatest(): Promise<void> {
  const latest = live(await db.getAll('bodyweight')).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (latest) await db.setMeta('bodyweightKg', latest.kg);
}

/** One entry per day (id = date); saving again for the same day replaces it. */
export async function saveBodyweight(kg: number, date: string = localDate()): Promise<void> {
  await db.put('bodyweight', { id: date, date, kg: roundKg(kg), updatedAt: Date.now() });
  await syncLatest();
}

export async function deleteBodyweight(date: string): Promise<void> {
  const entry = await db.get('bodyweight', date);
  if (entry) await db.put('bodyweight', db.touch({ ...entry, deletedAt: Date.now() }));
  await syncLatest();
}
