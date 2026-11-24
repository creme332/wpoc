import { totalLoadKg } from './logic.ts';
import { type Exercise, type SetRecord, type Side, SIDES } from './types.ts';

/** One past (or current) session of a single exercise. */
export interface SessionSets {
  workoutId: string;
  startedAt: number;
  bodyweightKg: number;
  sets: SetRecord[];
}

export type PrKind = 'added' | 'total' | 'reps' | 'e1rm' | 'hold';
export interface Pr {
  kind: PrKind;
  label: string;
  value: number;
}

export interface SetMetrics {
  /** external load; for assisted exercises a larger (less negative) value is better */
  added?: number;
  total?: number;
  e1rm?: number;
  reps?: number;
  hold?: number;
}

const working = (sets: SetRecord[]): SetRecord[] =>
  sets.filter((s) => s.setType !== 'warmup' && s.deletedAt === undefined);

/** Epley on total system load, so a changing bodyweight is accounted for. */
export const epley = (loadKg: number, reps: number): number =>
  reps <= 1 ? loadKg : Number((loadKg * (1 + reps / 30)).toFixed(4));

const r2 = (n: number): number => Math.round(n * 100) / 100;

export function setMetrics(ex: Exercise, bodyweightKg: number, s: SetRecord): SetMetrics {
  const m: SetMetrics = {};
  const loaded = ex.tracks.load && ex.loadMode !== 'none';
  if (ex.tracks.reps && s.reps !== undefined && s.reps >= 1) m.reps = s.reps;
  if (ex.tracks.duration && s.durationSeconds !== undefined && s.durationSeconds > 0) m.hold = s.durationSeconds;
  if (loaded) {
    m.added = s.externalLoadKg;
    const total = totalLoadKg(ex, bodyweightKg, s.externalLoadKg);
    if (ex.bodyweightRelevant) m.total = r2(total);
    if (m.reps !== undefined && total > 0) m.e1rm = r2(epley(total, m.reps));
  }
  return m;
}

export interface PrSummary {
  added?: number;
  total?: number;
  e1rm?: number;
  hold?: number;
  /** best reps at the exercise's most-used loads */
  repsAtLoad: { loadKg: number; reps: number }[];
}

const sessionSets = (sessions: SessionSets[]): { bw: number; s: SetRecord }[] =>
  sessions.flatMap((x) => working(x.sets).map((s) => ({ bw: x.bodyweightKg, s })));

/** The loads used most often (by number of working sets), most used first. */
function topLoads(rows: { s: SetRecord }[], n = 3): number[] {
  const counts = new Map<number, number>();
  for (const { s } of rows) counts.set(s.externalLoadKg, (counts.get(s.externalLoadKg) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, n).map(([l]) => l);
}

function bestRepsAt(rows: { s: SetRecord }[], load: number): number {
  return rows.reduce((best, { s }) => (s.externalLoadKg === load && s.reps !== undefined ? Math.max(best, s.reps) : best), 0);
}

export function prSummary(ex: Exercise, sessions: SessionSets[]): PrSummary {
  const rows = sessionSets(sessions);
  const out: PrSummary = { repsAtLoad: [] };
  const max = (cur: number | undefined, v: number | undefined): number | undefined =>
    v === undefined ? cur : cur === undefined ? v : Math.max(cur, v);
  for (const { bw, s } of rows) {
    const m = setMetrics(ex, bw, s);
    const added = max(out.added, m.added);
    const total = max(out.total, m.total);
    const e1rm = max(out.e1rm, m.e1rm);
    const hold = max(out.hold, m.hold);
    if (added !== undefined) out.added = added;
    if (total !== undefined) out.total = total;
    if (e1rm !== undefined) out.e1rm = e1rm;
    if (hold !== undefined) out.hold = hold;
  }
  if (ex.tracks.reps) {
    out.repsAtLoad = topLoads(rows).map((loadKg) => ({ loadKg, reps: bestRepsAt(rows, loadKg) }));
  }
  return out;
}

const fmtKg = (n: number): string => `${Number(n.toFixed(2))} kg`;

/**
 * PRs achieved by `current` compared with `prior`. Requires prior history (a first-ever session
 * sets the baseline rather than awarding everything).
 */
export function sessionPrs(ex: Exercise, prior: SessionSets[], current: SessionSets): Pr[] {
  const priorRows = sessionSets(prior);
  if (priorRows.length === 0) return [];
  const before = prSummary(ex, prior);
  const now = prSummary(ex, [current]);
  const prs: Pr[] = [];
  const beat = (a: number | undefined, b: number | undefined): a is number => a !== undefined && b !== undefined && a > b;

  if (beat(now.added, before.added)) {
    prs.push({
      kind: 'added',
      value: now.added,
      label: ex.loadMode === 'assisted' ? `Lowest assistance ${fmtKg(Math.abs(now.added))}` : `Added weight +${fmtKg(now.added)}`,
    });
  }
  if (beat(now.total, before.total)) prs.push({ kind: 'total', value: now.total, label: `Total load ${fmtKg(now.total)}` });
  if (beat(now.e1rm, before.e1rm)) prs.push({ kind: 'e1rm', value: now.e1rm, label: `Est. 1RM ${fmtKg(now.e1rm)}` });
  if (beat(now.hold, before.hold)) prs.push({ kind: 'hold', value: now.hold, label: `Longest hold ${now.hold}s` });

  if (ex.tracks.reps) {
    const curRows = sessionSets([current]);
    for (const loadKg of topLoads(priorRows)) {
      const prev = bestRepsAt(priorRows, loadKg);
      const cur = bestRepsAt(curRows, loadKg);
      if (cur > prev) {
        const where = loadKg === 0 ? 'bodyweight' : loadKg < 0 ? `${fmtKg(-loadKg)} assist` : `+${fmtKg(loadKg)}`;
        prs.push({ kind: 'reps', value: cur, label: `${cur} reps at ${where}` });
      }
    }
  }
  return prs;
}

/** The same sessions, keeping only sets logged on one side (unilateral exercises). */
export const sideOnly = (sessions: SessionSets[], side: Side | undefined): SessionSets[] =>
  sessions.map((x) => ({ ...x, sets: x.sets.filter((s) => s.side === side) }));

/** PRs compared per side, so the stronger leg never hides progress on the weaker one. */
export function sessionPrsPerSide(ex: Exercise, prior: SessionSets[], current: SessionSets): Pr[] {
  return [undefined, ...SIDES].flatMap((side) =>
    sessionPrs(ex, sideOnly(prior, side), sideOnly([current], side)[0] ?? current).map((p) =>
      side ? { ...p, label: `${side === 'left' ? 'Left' : 'Right'}: ${p.label}` } : p));
}
