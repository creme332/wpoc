import * as db from '../../storage/db.ts';
import { byId, h, mount } from '../dom.ts';
import { fmtDate, fmtSet } from '../../domain/logic.ts';
import { go } from '../nav.ts';
import { lineChart } from '../chart.ts';
import { monthGrid } from '../../domain/calendar.ts';
import { prSummary, sideOnly } from '../../domain/pr.ts';
import { exerciseSessions, live } from '../../services/sessions.ts';
import { exerciseSeries } from '../../domain/stats.ts';
import { SIDES, type Side } from '../../domain/types.ts';
import { fmtClock, fmtNum } from '../../domain/units.ts';
import { showWorkout } from './workout.ts';

const app = (): HTMLElement => byId('app');
const fmtDay = (t: number): string => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
const fmtStart = (t: number): string => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

function tabs(active: 'workouts' | 'exercises'): HTMLElement {
  const tab = (id: 'workouts' | 'exercises', label: string): HTMLElement =>
    h('button', { type: 'button', class: id === active ? 'seg on' : 'seg', 'aria-pressed': String(id === active), onclick: () => void showHistory(id) }, label);
  return h('div', { class: 'segs' }, tab('workouts', 'Workouts'), tab('exercises', 'Exercises'));
}

let shown = { y: new Date().getFullYear(), m: new Date().getMonth() };

function calendar(list: { id: string; startedAt: number }[], onMove: () => void): HTMLElement {
  const move = (d: number): void => {
    const n = new Date(shown.y, shown.m + d, 1);
    shown = { y: n.getFullYear(), m: n.getMonth() };
    onMove();
  };
  const today = new Date().toDateString();
  const title = new Date(shown.y, shown.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return h('section', { class: 'card cal' },
    h('div', { class: 'cal-head' },
      h('button', { type: 'button', class: 'secondary', 'aria-label': 'Previous month', onclick: () => move(-1) }, '‹'),
      h('strong', null, title),
      h('button', { type: 'button', class: 'secondary', 'aria-label': 'Next month', onclick: () => move(1) }, '›')),
    h('div', { class: 'cal-grid' },
      ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => h('span', { class: 'cal-dow' }, d)),
      monthGrid(shown.y, shown.m, list).flat().map((c) => {
        const cls = `cal-day${c.inMonth ? '' : ' out'}${c.ids.length ? ` on${c.ids.length > 1 ? ' multi' : ''}` : ''}`;
        const label = `${c.date}${c.ids.length ? `, ${c.ids.length} workout${c.ids.length > 1 ? 's' : ''}` : ''}`;
        const last = c.ids.at(-1);
        return last
          ? h('button', { type: 'button', class: cls, 'aria-label': label, onclick: () => void showWorkout(last, () => go('history')) }, c.day)
          : h('span', { class: cls, 'aria-label': label, ...(new Date(c.date + 'T00:00').toDateString() === today ? { 'aria-current': 'date' } : {}) }, c.day);
      })));
}

export async function showHistory(tab: 'workouts' | 'exercises' = 'workouts'): Promise<void> {
  if (tab === 'exercises') return showExerciseList();
  const [workouts, wes, sets, routines] = await Promise.all([
    db.getAll('workouts'), db.getAll('workoutExercises'), db.getAll('sets'), db.getAll('routines'),
  ]);
  const routineName = new Map(routines.map((r) => [r.id, r.name]));
  const weWorkout = new Map(live(wes).map((we) => [we.id, we.workoutId]));
  const counts = new Map<string, number>();
  for (const s of live(sets)) {
    const wid = weWorkout.get(s.workoutExerciseId);
    if (wid && s.setType !== 'warmup') counts.set(wid, (counts.get(wid) ?? 0) + 1);
  }
  const list = live(workouts).sort((a, b) => b.startedAt - a.startedAt);
  mount(app(),
    tabs('workouts'),
    calendar(list, () => void showHistory('workouts')),
    list.length === 0 ? h('p', { class: 'sub' }, 'No workouts yet.') : null,
    h('ul', { class: 'history' }, list.map((w) =>
      h('li', null, h('button', { type: 'button', class: 'secondary block left', onclick: () => void showWorkout(w.id, () => go('history')) },
        h('strong', null, `${fmtDay(w.startedAt)} ${fmtStart(w.startedAt)} · ${w.routineId ? (routineName.get(w.routineId) ?? 'Workout') : 'Workout'}`),
        h('span', { class: 'sub' },
          ` ${counts.get(w.id) ?? 0} sets`,
          w.completedAt ? ` · ${fmtClock((w.completedAt - w.startedAt) / 1000)}` : '',
          w.status === 'completed' ? '' : ` · ${w.status.replace('_', ' ')}`))))),
  );
}

async function showExerciseList(): Promise<void> {
  const [exercises, wes] = await Promise.all([db.getAll('exercises'), db.getAll('workoutExercises')]);
  const used = new Set(live(wes).map((we) => we.exerciseId));
  const list = live(exercises).filter((e) => used.has(e.id)).sort((a, b) => a.name.localeCompare(b.name));
  mount(app(),
    tabs('exercises'),
    list.length === 0 ? h('p', { class: 'sub' }, 'Log a workout to see exercise history.') : null,
    h('ul', { class: 'history' }, list.map((e) =>
      h('li', null, h('button', { type: 'button', class: 'secondary block left', onclick: () => void showExerciseDetail(e.id) }, e.name)))),
  );
}

async function showExerciseDetail(id: string): Promise<void> {
  const ex = await db.get('exercises', id);
  if (!ex) return;
  const sessions = await exerciseSessions(id);
  const line = (label: string, v: number | undefined, unit: string): HTMLElement | null =>
    v === undefined ? null : h('li', null, h('span', null, label), h('strong', null, `${fmtNum(v)} ${unit}`));
  const sided = SIDES.filter((sd) => sessions.some((x) => x.sets.some((s) => s.side === sd)));
  const groups = sided.length ? sided : [undefined];
  const title = (g: Side | undefined, t: string): string => (g ? `${g === 'left' ? 'Left' : 'Right'} · ${t}` : t);
  const perSide = groups.flatMap((g) => {
    const part = g || sided.length ? sideOnly(sessions, g) : sessions;
    const prs = prSummary(ex, part);
    const series = exerciseSeries(ex, part);
    return [
      h('section', { class: 'card' },
        h('h2', null, title(g, 'Personal records')),
        sessions.length === 0 ? h('p', { class: 'sub' }, 'No completed sessions yet.') : h('ul', { class: 'kv' },
          line(ex.loadMode === 'assisted' ? 'Lowest assistance' : 'Added weight', prs.added === undefined ? undefined : Math.abs(prs.added), 'kg'),
          line('Total load', prs.total, 'kg'),
          line('Est. 1RM (total load)', prs.e1rm, 'kg'),
          line('Longest hold', prs.hold, 's'),
          prs.repsAtLoad.map((r) => line(`Reps at ${r.loadKg === 0 ? 'bodyweight' : `${r.loadKg > 0 ? '+' : ''}${fmtNum(r.loadKg)} kg`}`, r.reps, 'reps')),
        ),
      ),
      h('section', { class: 'card' },
        h('h2', null, title(g, series.metric)),
        series.points.length === 0
          ? h('p', { class: 'sub' }, 'Not enough data yet.')
          : lineChart(series.points.map((p) => ({ x: p.t, y: p.value })), {
              label: `${series.metric} over time for ${ex.name}${g ? ` (${g})` : ''}`, fmtX: fmtDay, fmtY: (y) => fmtNum(y),
            }),
      ),
    ];
  });
  mount(app(),
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Back', onclick: () => void showHistory('exercises') }, '‹'),
      h('div', { class: 'bar-title' }, h('strong', null, ex.name), h('span', { class: 'elapsed' }, `${sessions.length} sessions`)),
    ),
    perSide,
    h('h2', null, 'Sessions'),
    [...sessions].reverse().slice(0, 30).map((s) =>
      h('section', { class: 'card' },
        h('p', null, h('b', null, fmtDay(s.startedAt)), h('span', { class: 'sub' }, ` · bodyweight ${fmtNum(s.bodyweightKg)} kg`)),
        h('p', null, [...s.sets].sort((a, b) => a.order - b.order).map((x) => `${fmtSet(ex, x)}${x.setType === 'warmup' ? ' (w)' : ''}`).join(' · ')))),
    h('p', { class: 'sub' }, `Last updated ${fmtDate(Date.now())}`),
  );
}
