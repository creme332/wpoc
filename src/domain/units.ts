import type { Exercise } from './types.ts';

/** All weights are metric: stored, entered and displayed in kg. */
export const roundKg = (kg: number): number => Number(kg.toFixed(3));

/** Value shown/edited in the UI, rounded to 0.1 kg. */
export const displayLoad = (kg: number): number => Number(kg.toFixed(1));

export const stepFor = (ex: Pick<Exercise, 'incrementKg'>): number => ex.incrementKg;

export const fmtNum = (n: number): string => String(Number(n.toFixed(2)));

export function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
