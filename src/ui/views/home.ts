import { saveBodyweight, validKg } from '../../services/bodyweight.ts';
import * as db from '../../storage/db.ts';
import { exportBackup } from '../../services/export.ts';
import { byId, h, mount, snack } from '../dom.ts';
import { fmtDate } from '../../domain/logic.ts';
import { go } from '../nav.ts';
import { currentBodyweightKg, live } from '../../services/sessions.ts';
import type { Workout, WorkoutExercise } from '../../domain/types.ts';
import { exitViewer } from '../../services/viewer.ts';
import { pendingRoutineUpdates } from '../../services/routine-updates.ts';
import { showRoutineUpdates } from './routine-updates.ts';
import { showWorkout } from './workout.ts';

export interface StartOpts {
  routineId?: string;
  /** copy structure and prescription from a previous workout */
  fromWorkoutId?: string;
}

export async function startWorkout(opts: StartOpts = {}): Promise<void> {
  const now = Date.now();
  const bodyweightKg = await currentBodyweightKg();
  if (bodyweightKg === undefined) return snack('Enter your bodyweight first');
  const source = opts.fromWorkoutId ? await db.get('workouts', opts.fromWorkoutId) : undefined;
  const routineId = opts.routineId ?? source?.routineId;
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
  const exMap = new Map((await db.getAll('exercises')).map((e) => [e.id, e]));
  const copies: WorkoutExercise[] = [];
  if (source) {
    const wes = live(await db.getByIndex('workoutExercises', 'workoutId', source.id)).sort((a, b) => a.order - b.order);
    for (const we of wes) copies.push({ ...we, id: db.uuid(), updatedAt: now, workoutId: workout.id, notes: '' });
  } else if (opts.routineId) {
    const res = live(await db.getByIndex('routineExercises', 'routineId', opts.routineId)).sort((a, b) => a.order - b.order);
    for (const r of res) {
      const { routineId: _r, ...prescription } = r;
      copies.push({
        ...prescription,
        id: db.uuid(),
        updatedAt: now,
        workoutId: workout.id,
        exerciseName: exMap.get(r.exerciseId)?.name ?? 'Exercise',
      });
    }
  }
  for (const value of copies) writes.push({ store: 'workoutExercises', value });
  await db.putMany(writes);
  await showWorkout(workout.id, () => go('train'));
}

export async function showHome(): Promise<void> {
  const app = byId('app');
  if (db.inViewer()) {
    const [workouts, sets] = await Promise.all([db.getAll('workouts'), db.getAll('sets')]);
    return mount(app,
      h('section', { class: 'banner' },
        h('p', null, 'Viewing a backup (read-only)'),
        h('p', { class: 'sub' }, `${live(workouts).length} workouts · ${live(sets).length} sets. Nothing you do here changes your data.`),
        h('button', { type: 'button', class: 'secondary', onclick: () => void exitViewer() }, 'Exit viewer'),
      ),
      h('button', { type: 'button', class: 'primary block big', onclick: () => go('history') }, 'Open history'),
    );
  }

  const [workouts, routines, lastBackupAt, bw] = await Promise.all([
    db.getAll('workouts'),
    db.getAll('routines'),
    db.getMeta<number | null>('lastBackupAt', null),
    currentBodyweightKg(),
  ]);
  const all = live(workouts).sort((a, b) => b.startedAt - a.startedAt);
  const current = all.find((w) => w.status === 'in_progress');
  const lastDone = all.find((w) => w.status === 'completed');
  const names = new Map(routines.map((r) => [r.id, r.name]));
  const staleDays = lastBackupAt === null ? Infinity : (Date.now() - lastBackupAt) / 86_400_000;

  const backupBanner = h('section', { class: staleDays > 7 ? 'banner warn' : 'banner' },
    h('p', null, 'Your data exists only on this device until you export a backup.'),
    h('p', { class: 'sub' }, lastBackupAt === null ? 'Last backup: never' : `Last backup: ${fmtDate(lastBackupAt)}`),
    h('button', {
      type: 'button',
      class: 'secondary',
      onclick: () => void exportBackup().then((ok) => (ok ? showHome() : undefined), (e) => snack(`Backup failed: ${String(e)}`)),
    }, 'Export backup (JSON)'),
  );

  if (bw === undefined) {
    const input = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '20', placeholder: 'kg', 'aria-label': 'Bodyweight (kg)' });
    return mount(app, backupBanner,
      h('section', { class: 'card' },
        h('h2', null, 'Set your bodyweight'),
        h('p', { class: 'sub' }, 'Needed so total-load PRs stay accurate as your weight changes.'),
        input,
        h('button', {
          type: 'button',
          class: 'primary block',
          onclick: () => {
            const v = parseFloat(input.value);
            if (!validKg(v)) return snack('Enter a bodyweight between 20 and 500 kg');
            void saveBodyweight(v).then(showHome);
          },
        }, 'Save'),
      ));
  }

  // A failure here must not stop the user from starting a workout.
  const updates = current ? [] : await pendingRoutineUpdates().catch((e) => {
    snack(`Could not check routine updates: ${String(e)}`);
    return [];
  });

  mount(app,
    backupBanner,
    updates.length > 0
      ? h('section', { class: 'banner' },
          h('p', null, `Routine updates: ${updates.map((u) => u.name).join(', ')}`),
          h('button', { type: 'button', class: 'secondary', onclick: () => void showRoutineUpdates() }, 'Review'))
      : null,
    current
      ? h('button', { type: 'button', class: 'primary block big', onclick: () => void showWorkout(current.id, () => go('train')) }, 'Resume workout')
      : [
          live(routines).map((r) =>
            h('button', { type: 'button', class: 'primary block big', onclick: () => void startWorkout({ routineId: r.id }) }, `Start ${r.name}`)),
          lastDone
            ? h('button', { type: 'button', class: 'secondary block', onclick: () => void startWorkout({ fromWorkoutId: lastDone.id }) },
                `Repeat last workout (${lastDone.routineId ? (names.get(lastDone.routineId) ?? 'Workout') : 'Workout'}, ${fmtDate(lastDone.startedAt)})`)
            : null,
          h('button', { type: 'button', class: 'secondary block', onclick: () => void startWorkout() }, 'Start empty workout'),
        ],
    h('p', { class: 'sub center' }, `Bodyweight ${bw} kg · update it on the Body tab`),
  );
}
