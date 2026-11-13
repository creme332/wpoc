import * as db from '../db.ts';
import { byId, h, mount, snack } from '../dom.ts';
import { type Draft, fmtPrescription, fmtSet, fmtDate, suggestDraft } from '../logic.ts';
import { cancelRest, endRest, startRest } from '../rest.ts';
import { newExercise } from '../seed.ts';
import type { Exercise, Id, LoadMode, SetRecord, Workout, WorkoutExercise } from '../types.ts';
import { fmtClock, fmtNum, roundKg, stepFor } from '../units.ts';

interface PrevSession {
  startedAt: number;
  sets: SetRecord[];
}
interface Card {
  we: WorkoutExercise;
  ex: Exercise;
  sets: SetRecord[];
  prev: PrevSession[];
}
interface Model {
  workout: Workout;
  routineName: string;
  cards: Card[];
}

const live = <T extends { deletedAt?: number }>(xs: T[]): T[] => xs.filter((x) => x.deletedAt === undefined);
const bySet = (a: SetRecord, b: SetRecord): number => a.order - b.order || a.completedAt - b.completedAt;

const state = {
  id: '' as Id,
  onExit: (() => undefined) as () => void,
  drafts: new Map<Id, Draft>(),
  prevCache: new Map<Id, PrevSession[]>(),
  clock: undefined as number | undefined,
  lock: null as WakeLockSentinel | null,
};

const app = (): HTMLElement => byId('app');

async function acquireLock(): Promise<void> {
  try {
    state.lock = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    state.lock = null; // not critical
  }
}
function releaseLock(): void {
  void state.lock?.release();
  state.lock = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.id && state.clock !== undefined) void acquireLock();
});

async function previousSessions(exerciseId: Id, excludeWorkoutId: Id, n = 3): Promise<PrevSession[]> {
  const cached = state.prevCache.get(exerciseId);
  if (cached) return cached;
  const wes = live(await db.getByIndex('workoutExercises', 'exerciseId', exerciseId)).filter(
    (we) => we.workoutId !== excludeWorkoutId,
  );
  const items: { w: Workout; we: WorkoutExercise }[] = [];
  for (const we of wes) {
    const w = await db.get('workouts', we.workoutId);
    if (w && w.deletedAt === undefined && w.status === 'completed') items.push({ w, we });
  }
  items.sort((a, b) => b.w.startedAt - a.w.startedAt);
  const out: PrevSession[] = [];
  for (const { w, we } of items.slice(0, n)) {
    const sets = live(await db.getByIndex('sets', 'workoutExerciseId', we.id))
      .filter((s) => s.setType !== 'warmup')
      .sort(bySet);
    out.push({ startedAt: w.startedAt, sets });
  }
  state.prevCache.set(exerciseId, out);
  return out;
}

async function loadModel(): Promise<Model> {
  const workout = await db.get('workouts', state.id);
  if (!workout) throw new Error('Workout not found');
  const routine = workout.routineId ? await db.get('routines', workout.routineId) : undefined;
  const exMap = new Map((await db.getAll('exercises')).map((e) => [e.id, e]));
  const wes = live(await db.getByIndex('workoutExercises', 'workoutId', state.id)).sort((a, b) => a.order - b.order);
  const cards: Card[] = [];
  for (const we of wes) {
    const ex = exMap.get(we.exerciseId);
    if (!ex) continue;
    const sets = live(await db.getByIndex('sets', 'workoutExerciseId', we.id)).sort(bySet);
    cards.push({ we, ex, sets, prev: await previousSessions(we.exerciseId, state.id) });
  }
  return { workout, routineName: routine?.name ?? 'Workout', cards };
}

async function refresh(): Promise<void> {
  render(await loadModel());
}

function stepper(
  label: string,
  get: () => number,
  set: (n: number) => void,
  step: number,
  unit: string,
): HTMLElement {
  const input = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: fmtNum(get()), 'aria-label': label });
  const apply = (n: number): void => {
    const v = Math.max(0, Number(n.toFixed(2)));
    set(v);
    input.value = fmtNum(v);
  };
  input.addEventListener('change', () => {
    const n = parseFloat(input.value);
    if (Number.isFinite(n)) apply(n);
    else input.value = fmtNum(get());
  });
  input.addEventListener('focus', () => input.select());
  return h(
    'div',
    { class: 'stepper' },
    h('span', { class: 'lbl' }, `${label}${unit ? ` (${unit})` : ''}`),
    h('div', { class: 'stepper-row' },
      h('button', { type: 'button', class: 'step', 'aria-label': `Decrease ${label}`, onclick: () => apply(get() - step) }, '−'),
      input,
      h('button', { type: 'button', class: 'step', 'aria-label': `Increase ${label}`, onclick: () => apply(get() + step) }, '+'),
    ),
  );
}

function draftFor(c: Card): Draft {
  let d = state.drafts.get(c.we.id);
  if (!d) {
    d = suggestDraft(c.ex, c.we, c.sets, c.prev.map((p) => p.sets));
    state.drafts.set(c.we.id, d);
  }
  return d;
}

async function logSet(c: Card, d: Draft): Promise<void> {
  const { ex, we } = c;
  const sign = ex.loadMode === 'assisted' ? -1 : 1;
  const load = ex.tracks.load ? sign * roundKg(d.load) : 0;
  const base = {
    externalLoadKg: load,
    setType: d.warmup ? ('warmup' as const) : ('working' as const),
    ...(ex.tracks.reps ? { reps: d.reps } : {}),
    ...(ex.tracks.duration ? { durationSeconds: d.dur } : {}),
  };
  if (d.editingSetId) {
    const existing = c.sets.find((s) => s.id === d.editingSetId);
    if (existing) {
      const { reps: _r, durationSeconds: _d, ...rest } = existing;
      await db.put('sets', db.touch({ ...rest, ...base }));
    }
    state.drafts.delete(we.id);
    return refresh();
  }
  const now = Date.now();
  const rest = we.targetRestSeconds;
  const set: SetRecord = {
    id: db.uuid(),
    updatedAt: now,
    workoutExerciseId: we.id,
    order: Math.max(0, ...c.sets.map((s) => s.order)) + 1,
    completedAt: now,
    ...base,
    ...(rest ? { restTargetSeconds: rest, restStartedAt: now } : {}),
  };
  await db.put('sets', set);
  state.drafts.delete(we.id);
  if (rest) void startRest(set.id, rest, now);
  snack(`Set ${c.sets.length + 1} logged`, 'Undo', () => void deleteSet(set, true));
  await refresh();
}

async function deleteSet(set: SetRecord, quiet = false): Promise<void> {
  cancelRest(set.id);
  await db.put('sets', db.touch({ ...set, deletedAt: Date.now() }));
  state.drafts.clear();
  if (!quiet) {
    snack('Set deleted', 'Undo', () => {
      const { deletedAt: _x, ...restored } = set;
      void db.put('sets', db.touch(restored)).then(() => { state.drafts.clear(); return refresh(); });
    });
  }
  await refresh();
}

async function move(m: Model, index: number, dir: -1 | 1): Promise<void> {
  const target = index + dir;
  if (target < 0 || target >= m.cards.length) return;
  const wes = m.cards.map((c) => c.we);
  const [item] = wes.splice(index, 1);
  if (!item) return;
  wes.splice(target, 0, item);
  await db.putMany(wes.map((we, i) => ({ store: 'workoutExercises' as const, value: db.touch({ ...we, order: i }) })));
  await refresh();
}

async function removeExercise(we: WorkoutExercise): Promise<void> {
  await db.put('workoutExercises', db.touch({ ...we, deletedAt: Date.now() }));
  snack(`Removed ${we.exerciseName}`, 'Undo', () => {
    const { deletedAt: _x, ...restored } = we;
    void db.put('workoutExercises', db.touch(restored)).then(refresh);
  });
  await refresh();
}

function renderCard(m: Model, c: Card, index: number): HTMLElement {
  const { ex, we } = c;
  const d = draftFor(c);
  const step = stepFor(ex);
  const editing = d.editingSetId !== undefined;
  const editingIndex = c.sets.findIndex((s) => s.id === d.editingSetId);

  const steppers: HTMLElement[] = [];
  if (ex.tracks.load && ex.loadMode !== 'none') {
    steppers.push(stepper(ex.loadMode === 'assisted' ? 'Assistance' : 'Added load', () => d.load, (n) => (d.load = n), step, 'kg'));
  }
  if (ex.tracks.reps) steppers.push(stepper('Reps', () => d.reps, (n) => (d.reps = n), 1, ''));
  if (ex.tracks.duration) steppers.push(stepper('Time', () => d.dur, (n) => (d.dur = n), 5, 's'));

  const warmBtn = h('button', {
    type: 'button',
    class: 'chip',
    'aria-pressed': String(d.warmup),
    onclick: (e) => {
      d.warmup = !d.warmup;
      (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(d.warmup));
    },
  }, 'Warm-up');

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' },
      h('div', null,
        h('h2', null, we.exerciseName),
        h('p', { class: 'sub' }, fmtPrescription(we, ex) || 'No prescription'),
      ),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'icon', 'aria-label': 'Move up', onclick: () => void move(m, index, -1) }, '↑'),
        h('button', { type: 'button', class: 'icon', 'aria-label': 'Move down', onclick: () => void move(m, index, 1) }, '↓'),
        h('button', { type: 'button', class: 'icon', 'aria-label': `Remove ${we.exerciseName}`, onclick: () => void removeExercise(we) }, '✕'),
      ),
    ),
    c.prev.length
      ? h('ul', { class: 'prev' }, c.prev.map((p) =>
          h('li', null, h('b', null, fmtDate(p.startedAt)), ' ', p.sets.map((s) => fmtSet(ex, s)).join(' · ') || 'no sets')))
      : h('p', { class: 'sub' }, 'No previous sessions'),
    h('ol', { class: 'sets' }, c.sets.map((s, i) =>
      h('li', { class: s.id === d.editingSetId ? 'set editing' : 'set' },
        h('button', {
          type: 'button',
          class: 'set-main',
          onclick: () => {
            state.drafts.set(we.id, {
              load: Math.abs(s.externalLoadKg),
              reps: s.reps ?? 0,
              dur: s.durationSeconds ?? 0,
              warmup: s.setType === 'warmup',
              editingSetId: s.id,
            });
            void refresh();
          },
        }, `${i + 1}. ${fmtSet(ex, s)}`, s.setType === 'warmup' ? h('em', null, ' warm-up') : null),
        h('button', { type: 'button', class: 'icon', 'aria-label': `Delete set ${i + 1}`, onclick: () => void deleteSet(s) }, '✕'),
      ))),
    h('div', { class: 'draft' },
      h('div', { class: 'steppers' }, steppers),
      h('div', { class: 'draft-actions' },
        warmBtn,
        editing
          ? h('button', { type: 'button', class: 'chip', onclick: () => { state.drafts.delete(we.id); void refresh(); } }, 'Cancel')
          : null,
      ),
      h('button', { type: 'button', class: 'done', onclick: () => void logSet(c, d) },
        editing ? `Update set ${editingIndex + 1}` : `Done · set ${c.sets.length + 1}`),
    ),
  );
}

function render(m: Model): void {
  const y = window.scrollY;
  const elapsed = h('span', { class: 'elapsed' });
  const tick = (): void => {
    elapsed.textContent = fmtClock((Date.now() - m.workout.startedAt) / 1000);
  };
  tick();
  clearInterval(state.clock);
  state.clock = window.setInterval(tick, 1000);

  mount(app(),
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Back to home', onclick: () => leave() }, '‹'),
      h('div', { class: 'bar-title' }, h('strong', null, m.routineName), elapsed),
      h('button', { type: 'button', class: 'primary small', onclick: () => void finish(m) }, 'Finish'),
    ),
    m.cards.map((c, i) => renderCard(m, c, i)),
    h('button', { type: 'button', class: 'secondary block', onclick: () => void showPicker(m) }, '+ Add exercise'),
    h('button', { type: 'button', class: 'link', onclick: () => void discard() }, 'Discard workout'),
  );
  window.scrollTo(0, y);
}

function leave(): void {
  clearInterval(state.clock);
  state.clock = undefined;
  releaseLock();
  state.onExit();
}

async function finish(m: Model): Promise<void> {
  if (!confirm('Finish this workout?')) return;
  await endRest();
  const done = db.touch({ ...m.workout, status: 'completed' as const, completedAt: Date.now() });
  await db.put('workouts', done);
  clearInterval(state.clock);
  state.clock = undefined;
  releaseLock();
  const working = m.cards.reduce((n, c) => n + c.sets.filter((s) => s.setType !== 'warmup').length, 0);
  mount(app(),
    h('section', { class: 'card summary' },
      h('h2', null, 'Workout complete'),
      h('p', null, `${working} working sets · ${fmtClock(((done.completedAt ?? Date.now()) - done.startedAt) / 1000)}`),
      h('ul', null, m.cards.filter((c) => c.sets.length).map((c) =>
        h('li', null, h('b', null, c.we.exerciseName), ': ', c.sets.map((s) => fmtSet(c.ex, s)).join(' · ')))),
      h('button', { type: 'button', class: 'primary block', onclick: () => state.onExit() }, 'Done'),
    ),
  );
}

async function discard(): Promise<void> {
  if (!confirm('Discard this workout? Logged sets stay in your data but the workout is marked abandoned.')) return;
  await endRest();
  const w = await db.get('workouts', state.id);
  if (w) await db.put('workouts', db.touch({ ...w, status: 'abandoned' as const }));
  leave();
}

async function addExercise(m: Model, ex: Exercise): Promise<void> {
  const order = Math.max(-1, ...m.cards.map((c) => c.we.order)) + 1;
  const we: WorkoutExercise = {
    id: db.uuid(),
    updatedAt: Date.now(),
    workoutId: m.workout.id,
    exerciseId: ex.id,
    exerciseName: ex.name,
    order,
    notes: '',
    targetRestSeconds: 120,
  };
  await db.put('workoutExercises', we);
  await refresh();
}

async function showPicker(m: Model): Promise<void> {
  const exercises = live(await db.getAll('exercises')).filter((e) => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
  const name = h('input', { type: 'text', maxlength: '60', placeholder: 'New exercise name', 'aria-label': 'New exercise name' });
  const mode = h('select', { 'aria-label': 'Load type' },
    h('option', { value: 'added' }, 'Added weight'),
    h('option', { value: 'assisted' }, 'Assisted'),
    h('option', { value: 'none' }, 'No external load'));
  const reps = h('input', { type: 'checkbox', checked: true });
  const dur = h('input', { type: 'checkbox' });
  const create = async (): Promise<void> => {
    const n = name.value.trim();
    if (!n) return;
    if (!reps.checked && !dur.checked) return snack('Track reps, time, or both');
    const loadMode = mode.value as LoadMode;
    const ex = newExercise({ name: n, loadMode, bodyweightRelevant: loadMode !== 'none', reps: reps.checked, duration: dur.checked });
    await db.put('exercises', ex);
    await addExercise(m, ex);
  };
  mount(app(),
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Back', onclick: () => void refresh() }, '‹'),
      h('div', { class: 'bar-title' }, h('strong', null, 'Add exercise')),
    ),
    h('ul', { class: 'picker' }, exercises.map((e) =>
      h('li', null, h('button', { type: 'button', class: 'secondary block', onclick: () => void addExercise(m, e) }, e.name)))),
    h('section', { class: 'card' },
      h('h2', null, 'New exercise'),
      name, mode,
      h('label', { class: 'check' }, reps, ' Track reps'),
      h('label', { class: 'check' }, dur, ' Track time'),
      h('button', { type: 'button', class: 'primary block', onclick: () => void create() }, 'Create and add'),
    ),
  );
}

export async function showWorkout(id: Id, onExit: () => void): Promise<void> {
  if (state.id !== id) {
    state.drafts.clear();
    state.prevCache.clear();
  }
  state.id = id;
  state.onExit = onExit;
  void acquireLock();
  await refresh();
}
