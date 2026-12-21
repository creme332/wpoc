import { totalLoadKg } from './logic.ts';
import { setMetrics, type SessionSets } from './pr.ts';
import type { Exercise, SetRecord } from './types.ts';

const dayNumber = (date: string): number => {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
};

/** Trailing moving average over `windowDays` calendar days, per entry. */
export function movingAverage(
  points: { date: string; kg: number }[],
  windowDays = 7,
): { date: string; kg: number }[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p) => {
    const end = dayNumber(p.date);
    const inWindow = sorted.filter((q) => {
      const d = dayNumber(q.date);
      return d <= end && d > end - windowDays;
    });
    return { date: p.date, kg: Number((inWindow.reduce((s, q) => s + q.kg, 0) / inWindow.length).toFixed(2)) };
  });
}

/** Volume = sum of reps x load, using total system load when the exercise moves bodyweight. */
export function volumeKg(ex: Exercise, bodyweightKg: number, sets: SetRecord[]): number {
  return Number(
    sets
      .filter((s) => s.setType !== 'warmup' && s.deletedAt === undefined)
      .reduce((sum, s) => sum + (s.reps ?? 0) * Math.max(0, totalLoadKg(ex, bodyweightKg, s.externalLoadKg)), 0)
      .toFixed(1),
  );
}

export interface Series {
  metric: string;
  unit: string;
  points: { t: number; value: number }[];
}

/** One point per session: best estimated 1RM (loaded), most reps (reps only) or longest hold (timed). */
export function exerciseSeries(ex: Exercise, sessions: SessionSets[]): Series {
  const loaded = ex.tracks.load && ex.loadMode !== 'none' && ex.tracks.reps;
  const metric = loaded ? 'Est. 1RM' : ex.tracks.reps ? 'Best reps' : 'Longest hold';
  const unit = loaded ? 'kg' : ex.tracks.reps ? 'reps' : 's';
  const points: Series['points'] = [];
  for (const sess of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    let best: number | undefined;
    for (const s of sess.sets) {
      if (s.setType === 'warmup' || s.deletedAt !== undefined) continue;
      const m = setMetrics(ex, sess.bodyweightKg, s);
      const v = loaded ? m.e1rm : ex.tracks.reps ? m.reps : m.hold;
      if (v !== undefined && (best === undefined || v > best)) best = v;
    }
    if (best !== undefined) points.push({ t: sess.startedAt, value: best });
  }
  return { metric, unit, points };
}
