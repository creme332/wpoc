import type { Exercise, SetRecord, Side, WorkoutExercise } from './types.ts';
import { displayLoad, fmtNum } from './units.ts';

/** Editable values for the next set. `load` is in kg (positive for assistance). */
export interface Draft {
  load: number;
  reps: number;
  dur: number;
  warmup: boolean;
  side?: Side;
  note?: string;
  editingSetId?: string;
}

/** Total system load = bodyweight + signed external load (when the exercise moves bodyweight). */
export function totalLoadKg(
  ex: Pick<Exercise, 'bodyweightRelevant'>,
  bodyweightKg: number,
  externalLoadKg: number,
): number {
  return ex.bodyweightRelevant ? bodyweightKg + externalLoadKg : externalLoadKg;
}

const isWorking = (s: SetRecord): boolean => s.setType !== 'warmup';

/** Unilateral exercises alternate: left first, then the opposite of the last logged set. */
export const nextSide = (logged: SetRecord[]): Side =>
  logged[logged.length - 1]?.side === 'left' ? 'right' : 'left';

/**
 * Pre-fill for the next set: last working set logged in this workout, else the first working set
 * of the most recent previous session, else the prescription. Unilateral exercises look only at
 * the draft's side (default: the side not logged last), falling back to sets without a side.
 */
export function suggestDraft(
  ex: Exercise,
  we: WorkoutExercise,
  logged: SetRecord[],
  prev: SetRecord[][],
  side?: Side,
): Draft {
  const s = ex.unilateral ? (side ?? nextSide(logged)) : undefined;
  const pick = (sets: SetRecord[] | undefined): SetRecord | undefined => {
    const w = sets?.filter(isWorking);
    return s ? (w?.find((x) => x.side === s) ?? w?.find((x) => x.side === undefined)) : w?.[0];
  };
  const lastLogged = s ? pick([...logged].reverse()) : [...logged].reverse().find(isWorking);
  const base = lastLogged ?? prev.map(pick).find((x) => x !== undefined);
  const durationOnly = ex.tracks.duration && !ex.tracks.reps;
  const sideField = s ? { side: s } : {};
  if (base) {
    return {
      load: Math.abs(displayLoad(base.externalLoadKg)),
      reps: base.reps ?? we.repMin ?? 5,
      dur: base.durationSeconds ?? (durationOnly ? (we.repMin ?? 30) : 30),
      warmup: false,
      ...sideField,
    };
  }
  return {
    load: Math.abs(displayLoad(we.targetLoadKg ?? 0)),
    reps: we.repMin ?? 5,
    dur: durationOnly ? (we.repMin ?? 30) : 30,
    warmup: false,
    ...sideField,
  };
}

export function fmtSet(ex: Exercise, s: SetRecord): string {
  const parts: string[] = [];
  if (ex.tracks.load && ex.loadMode !== 'none') {
    const v = fmtNum(Math.abs(s.externalLoadKg));
    parts.push(s.externalLoadKg < 0 ? `-${v}kg assist` : s.externalLoadKg > 0 ? `+${v}kg` : 'BW');
  }
  if (ex.tracks.reps && s.reps !== undefined) parts.push(parts.length ? `× ${s.reps}` : `${s.reps} reps`);
  if (ex.tracks.duration && s.durationSeconds !== undefined) parts.push(`${s.durationSeconds}s`);
  const text = parts.join(' ') || '-';
  return s.side ? `${text} ${s.side === 'left' ? 'L' : 'R'}` : text;
}

export function fmtPrescription(we: WorkoutExercise, ex: Exercise): string {
  const parts: string[] = [];
  if (we.plannedSets !== undefined && we.repMin !== undefined) {
    const range = we.repMax !== undefined && we.repMax !== we.repMin ? `${we.repMin}-${we.repMax}` : `${we.repMin}`;
    parts.push(`${we.plannedSets} × ${range}${ex.tracks.duration && !ex.tracks.reps ? 's' : ''}`);
  }
  if (we.targetLoadKg) parts.push(`@ +${fmtNum(we.targetLoadKg)}kg`);
  if (we.targetRpe !== undefined) parts.push(`RPE ${we.targetRpe}`);
  if (we.targetRestSeconds) parts.push(`rest ${Math.floor(we.targetRestSeconds / 60)}:${String(we.targetRestSeconds % 60).padStart(2, '0')}`);
  return parts.join(' · ');
}

export const fmtDate = (ts: number): string =>
  new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function localDate(ts: number = Date.now()): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const EXERCISE_GROUPS = ['Weighted', 'Assisted', 'Bodyweight', 'Timed', 'Archived'] as const;
export type ExerciseGroup = (typeof EXERCISE_GROUPS)[number];

/** Library grouping derived from how the exercise is tracked (no extra stored field). */
export function exerciseGroup(e: Exercise): ExerciseGroup {
  if (e.archived) return 'Archived';
  if (e.loadMode === 'assisted') return 'Assisted';
  if (e.loadMode === 'added') return 'Weighted';
  if (e.tracks.duration && !e.tracks.reps) return 'Timed';
  return 'Bodyweight';
}
