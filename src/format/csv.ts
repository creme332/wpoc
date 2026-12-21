import { localDate, totalLoadKg } from '../domain/logic.ts';
import type { Stores } from '../domain/types.ts';

/** Quotes as needed and neutralises spreadsheet formulas in text cells. */
function cell(v: string | number | boolean | undefined): string {
  if (v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
const row = (cells: (string | number | boolean | undefined)[]): string => cells.map(cell).join(',');
const live = <T extends { deletedAt?: number }>(xs: T[]): T[] => xs.filter((x) => x.deletedAt === undefined);

export const SETS_HEADER = [
  'date', 'workout_id', 'workout_status', 'routine', 'exercise_order', 'exercise', 'set_order', 'set_type', 'side',
  'external_load_kg', 'bodyweight_kg', 'total_load_kg', 'reps', 'duration_s', 'rpe', 'note',
  'rest_target_s', 'rest_measured_s', 'completed_at',
];

/** One row per set with bodyweight and total load joined on, for analysis in a spreadsheet. */
export function setsCsv(s: Stores): string {
  const exercises = new Map(s.exercises.map((e) => [e.id, e]));
  const routines = new Map(s.routines.map((r) => [r.id, r.name]));
  const workouts = new Map(live(s.workouts).map((w) => [w.id, w]));
  const wes = new Map(live(s.workoutExercises).map((we) => [we.id, we]));
  const rows: { key: [number, number, number]; line: string }[] = [];
  for (const set of live(s.sets)) {
    const we = wes.get(set.workoutExerciseId);
    const w = we ? workouts.get(we.workoutId) : undefined;
    if (!we || !w) continue;
    const ex = exercises.get(we.exerciseId);
    const total = totalLoadKg({ bodyweightRelevant: ex?.bodyweightRelevant ?? false }, w.bodyweightKg, set.externalLoadKg);
    const measured =
      set.restStartedAt !== undefined && set.restEndedAt !== undefined
        ? Math.round((set.restEndedAt - set.restStartedAt) / 1000)
        : undefined;
    rows.push({
      key: [w.startedAt, we.order, set.order],
      line: row([
        localDate(w.startedAt), w.id, w.status, w.routineId ? routines.get(w.routineId) : undefined,
        we.order + 1, we.exerciseName, set.order, set.setType, set.side, set.externalLoadKg, w.bodyweightKg,
        Number(total.toFixed(3)), set.reps, set.durationSeconds, set.rpe, set.note,
        set.restTargetSeconds, measured, new Date(set.completedAt).toISOString(),
      ]),
    });
  }
  rows.sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2]);
  return [row(SETS_HEADER), ...rows.map((r) => r.line)].join('\n') + '\n';
}

export function bodyweightCsv(s: Stores): string {
  const rows = live(s.bodyweight).sort((a, b) => a.date.localeCompare(b.date));
  return [row(['date', 'bodyweight_kg']), ...rows.map((b) => row([b.date, b.kg]))].join('\n') + '\n';
}
