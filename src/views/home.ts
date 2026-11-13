import * as db from '../db.ts';
import { exportBackup } from '../export.ts';
import { byId, h, mount, snack } from '../dom.ts';
import { fmtDate, localDate } from '../logic.ts';
import type { Workout, WorkoutExercise } from '../types.ts';
import { displayLoad, roundKg } from '../units.ts';
import { showWorkout } from './workout.ts';

export async function startWorkout(routineId?: string): Promise<void> {
  const now = Date.now();
  const bodyweightKg = await db.getMeta<number>('bodyweightKg', 80);
  const workout: Workout = {
    id: db.uuid(),
    updatedAt: now,
    status: 'in_progress',
    startedAt: now,
    bodyweightKg,
    notes: '',
    ...(routineId ? { routineId } : {}),
  };
  const writes: db.Write[] = [{ store: 'workouts', value: workout }];
  if (routineId) {
    const exMap = new Map((await db.getAll('exercises')).map((e) => [e.id, e]));
    const res = (await db.getByIndex('routineExercises', 'routineId', routineId))
      .filter((r) => r.deletedAt === undefined)
      .sort((a, b) => a.order - b.order);
    for (const r of res) {
      const { routineId: _r, ...prescription } = r;
      const we: WorkoutExercise = {
        ...prescription,
        id: db.uuid(),
        updatedAt: now,
        workoutId: workout.id,
        exerciseName: exMap.get(r.exerciseId)?.name ?? 'Exercise',
      };
      writes.push({ store: 'workoutExercises', value: we });
    }
  }
  await db.putMany(writes);
  await showWorkout(workout.id, () => void showHome());
}

export async function showHome(): Promise<void> {
  const [workouts, routines, lastBackupAt, bw] = await Promise.all([
    db.getAll('workouts'),
    db.getAll('routines'),
    db.getMeta<number | null>('lastBackupAt', null),
    db.getMeta<number>('bodyweightKg', 80),
  ]);
  const all = workouts.filter((w) => w.deletedAt === undefined).sort((a, b) => b.startedAt - a.startedAt);
  const current = all.find((w) => w.status === 'in_progress');
  const names = new Map(routines.map((r) => [r.id, r.name]));
  const staleDays = lastBackupAt === null ? Infinity : (Date.now() - lastBackupAt) / 86_400_000;

  const bwInput = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '20', value: String(displayLoad(bw)), 'aria-label': 'Bodyweight (kg)' });
  bwInput.addEventListener('change', () => {
    const v = parseFloat(bwInput.value);
    if (!Number.isFinite(v) || v <= 0) return void (bwInput.value = String(displayLoad(bw)));
    const kg = roundKg(v);
    const date = localDate();
    void Promise.all([
      db.setMeta('bodyweightKg', kg),
      db.put('bodyweight', { id: date, date, kg, updatedAt: Date.now() }),
    ]).then(() => snack('Bodyweight saved'));
  });

  mount(byId('app'),
    h('section', { class: staleDays > 7 ? 'banner warn' : 'banner' },
      h('p', null, 'Your data exists only on this device until you export a backup.'),
      h('p', { class: 'sub' }, lastBackupAt === null ? 'Last backup: never' : `Last backup: ${fmtDate(lastBackupAt)}`),
      h('button', {
        type: 'button',
        class: 'secondary',
        onclick: () => void exportBackup().then((ok) => (ok ? showHome() : undefined), (e) => snack(`Backup failed: ${String(e)}`)),
      }, 'Export backup (JSON)'),
    ),
    current
      ? h('button', { type: 'button', class: 'primary block big', onclick: () => void showWorkout(current.id, () => void showHome()) }, 'Resume workout')
      : [
          routines.filter((r) => r.deletedAt === undefined).map((r) =>
            h('button', { type: 'button', class: 'primary block big', onclick: () => void startWorkout(r.id) }, `Start ${r.name}`)),
          h('button', { type: 'button', class: 'secondary block', onclick: () => void startWorkout() }, 'Start empty workout'),
        ],
    h('section', { class: 'card row' },
      h('label', null, 'Bodyweight (kg) ', bwInput),
    ),
    h('h2', null, 'Recent'),
    h('ul', { class: 'history' }, all.filter((w) => w.status !== 'in_progress').slice(0, 10).map((w) =>
      h('li', null, `${fmtDate(w.startedAt)} · ${w.routineId ? (names.get(w.routineId) ?? 'Workout') : 'Workout'} · ${w.status}`))),
  );
}
