import type { StoreName, Stores, Write } from '../domain/types.ts';
import { STORE_NAMES } from '../domain/types.ts';

export interface MergeResult {
  writes: Write[];
  added: number;
  updated: number;
  skipped: number;
}

/**
 * Last-writer-wins per record by `updatedAt`. Ties keep the local copy. Soft deletes merge like any
 * other edit. Meta is never merged (it is per-device).
 */
export function mergeStores(local: Stores, incoming: Stores): MergeResult {
  const result: MergeResult = { writes: [], added: 0, updated: 0, skipped: 0 };
  for (const name of STORE_NAMES) {
    if (name === 'meta') continue;
    const mine = new Map((local[name] as { id: string; updatedAt: number }[]).map((r) => [r.id, r]));
    for (const rec of incoming[name] as { id: string; updatedAt: number }[]) {
      const existing = mine.get(rec.id);
      if (!existing) result.added++;
      else if (rec.updatedAt > existing.updatedAt) result.updated++;
      else {
        result.skipped++;
        continue;
      }
      result.writes.push({ store: name as StoreName, value: rec } as Write);
    }
  }
  return result;
}
