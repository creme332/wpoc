import * as db from '../../storage/db.ts';
import { byId, h, mount, snack } from '../dom.ts';
import { type Draft, fmtDate, fmtPrescription, fmtSet, suggestDraft } from '../../domain/logic.ts';
import { setNavVisible } from '../nav.ts';
import { type Pr, sessionPrsPerSide } from '../../domain/pr.ts';
import { cancelRest, endRest, startRest } from '../rest.ts';
import { buildIndex, search as fuzzy } from '../../domain/search.ts';
import { newExercise } from '../../services/seed.ts';
import { exerciseSessions, live } from '../../services/sessions.ts';
import { volumeKg } from '../../domain/stats.ts';
import type { Exercise, Id, LoadMode, SetRecord, Side, Workout, WorkoutExercise } from '../../domain/types.ts';
import { fmtClock, fmtNum, roundKg, stepFor } from '../../domain/units.ts';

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
  /** viewing a backup: nothing may be written */
  ro: boolean;
}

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
  if (document.visibilityState === 'visible' && state.clock !== undefined) void acquireLock();
});

async function previousSessions(exerciseId: Id, excludeId: Id, before: number): Promise<PrevSession[]> {
  const cached = state.prevCache.get(exerciseId);
  if (cached) return cached;
  const sessions = (await exerciseSessions(exerciseId, excludeId))
    .filter((s) => s.startedAt < before)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 3)
    .map((s) => ({ startedAt: s.startedAt, sets: s.sets.filter((x) => x.setType !== 'warmup').sort(bySet) }));
  state.prevCache.set(exerciseId, sessions);
  return sessions;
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
    cards.push({ we, ex, sets, prev: await previousSessions(we.exerciseId, state.id, workout.startedAt) });
  }
  return { workout, routineName: routine?.name ?? 'Workout', cards, ro: db.inViewer() };
}

async function refresh(): Promise<void> {
  render(await loadModel());
}

function stepper(label: string, get: () => number, set: (n: number) => void, step: number, unit: string): HTMLElement {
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
  return h('div', { class: 'stepper' },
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

/** Superset partner rule: no rest between members, rest after the last one in the group. */
function skipsRest(m: Model, c: Card): boolean {
  const g = c.we.supersetGroup;
  if (!g) return false;
  const i = m.cards.findIndex((x) => x.we.id === c.we.id);
  return m.cards[i + 1]?.we.supersetGroup === g;
}

async function logSet(m: Model, c: Card, d: Draft): Promise<void> {
  const { ex, we } = c;
  const sign = ex.loadMode === 'assisted' ? -1 : 1;
  const base = {
    externalLoadKg: ex.tracks.load ? sign * roundKg(d.load) : 0,
    setType: d.warmup ? ('warmup' as const) : ('working' as const),
    ...(ex.unilateral && d.side ? { side: d.side } : {}),
    ...(ex.tracks.reps ? { reps: d.reps } : {}),
    ...(ex.tracks.duration ? { durationSeconds: d.dur } : {}),
    ...(d.note ? { note: d.note } : {}),
  };
  if (d.editingSetId) {
    const existing = c.sets.find((s) => s.id === d.editingSetId);
    if (existing) {
      const { reps: _r, durationSeconds: _d, note: _n, ...rest } = existing;
      await db.put('sets', db.touch({ ...rest, ...base }));
    }
    state.drafts.delete(we.id);
    return refresh();
  }
  const now = Date.now();
  const rest = m.workout.status === 'in_progress' && !skipsRest(m, c) ? we.targetRestSeconds : undefined;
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
  snack(`Set ${c.sets.length + 1} logged`, 'Undo', () => void deleteSet(set, true), 4000);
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

/** Link this exercise with the next one as a superset, or unlink if already linked. */
async function toggleSuperset(m: Model, index: number): Promise<void> {
  const a = m.cards[index]?.we;
  const b = m.cards[index + 1]?.we;
  if (!a || !b) return snack('Move an exercise below this one to link a superset');
  const { supersetGroup: _a, ...aRest } = a;
  const { supersetGroup: _b, ...bRest } = b;
  if (a.supersetGroup && a.supersetGroup === b.supersetGroup) {
    const stillLinked = m.cards.filter((c) => c.we.supersetGroup === a.supersetGroup).length > 2;
    await db.putMany([
      { store: 'workoutExercises', value: db.touch(aRest) },
      ...(stillLinked ? [] : [{ store: 'workoutExercises' as const, value: db.touch(bRest) }]),
    ]);
    snack('Superset unlinked');
  } else {
    const used = new Set(m.cards.map((c) => c.we.supersetGroup));
    const group = a.supersetGroup ?? b.supersetGroup ?? 'ABCDEFGH'.split('').find((g) => !used.has(g)) ?? 'A';
    await db.putMany([
      { store: 'workoutExercises', value: db.touch({ ...a, supersetGroup: group }) },
      { store: 'workoutExercises', value: db.touch({ ...b, supersetGroup: group }) },
    ]);
    snack(`Superset ${group}: ${a.exerciseName} + ${b.exerciseName}. No rest between them.`);
  }
  await refresh();
}

/** Icon button with an accessible name plus a hover/focus tooltip (title for mouse, data-tip for the CSS tooltip). */
function iconBtn(label: string, glyph: string, onclick: () => void, pressed?: boolean): HTMLElement {
  return h('button', {
    type: 'button', class: 'icon tip', 'aria-label': label, title: label, 'data-tip': label,
    'aria-pressed': pressed === undefined ? null : String(pressed), onclick,
  }, glyph);
}

function renderCard(m: Model, c: Card, index: number): HTMLElement {
  const { ex, we } = c;
  const ro = m.ro;
  const d = draftFor(c);
  const editing = d.editingSetId !== undefined;
  const editingIndex = c.sets.findIndex((s) => s.id === d.editingSetId);

  const steppers: HTMLElement[] = [];
  if (ex.tracks.load && ex.loadMode !== 'none') {
    steppers.push(stepper(ex.loadMode === 'assisted' ? 'Assistance' : 'Added load', () => d.load, (n) => (d.load = n), stepFor(ex), 'kg'));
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

  const sideBtn = (side: Side): HTMLElement => h('button', {
    type: 'button',
    class: 'chip',
    'aria-pressed': String(d.side === side),
    onclick: () => {
      if (d.side === side) return;
      state.drafts.set(we.id, editing
        ? { ...d, side }
        : { ...suggestDraft(ex, we, c.sets, c.prev.map((p) => p.sets), side), warmup: d.warmup, ...(d.note ? { note: d.note } : {}) });
      void refresh();
    },
  }, side === 'left' ? 'Left' : 'Right');

  const noteInput = h('input', { type: 'text', maxlength: '200', placeholder: 'Set note', 'aria-label': 'Set note', value: d.note ?? '' });
  noteInput.addEventListener('input', () => (d.note = noteInput.value));

  const exNotes = h('textarea', { maxlength: '2000', rows: '2', 'aria-label': `Notes for ${we.exerciseName}`, disabled: ro }, we.notes);
  exNotes.addEventListener('change', () => void db.put('workoutExercises', db.touch({ ...we, notes: exNotes.value.trim() })));

  const group = we.supersetGroup;
  const linkedNext = group !== undefined && m.cards[index + 1]?.we.supersetGroup === group;

  return h('section', { class: group ? 'card ss' : 'card' },
    h('div', { class: 'card-head' },
      h('div', null,
        h('h2', null, we.exerciseName, group ? h('span', { class: 'badge' }, `Superset ${group}`) : null),
        h('p', { class: 'sub' }, fmtPrescription(we, ex) || 'No prescription'),
      ),
      ro ? null : h('div', { class: 'row-actions' },
        iconBtn(linkedNext ? 'Unlink superset' : 'Superset with the exercise below', '⛓', () => void toggleSuperset(m, index), linkedNext),
        iconBtn('Move up', '↑', () => void move(m, index, -1)),
        iconBtn('Move down', '↓', () => void move(m, index, 1)),
        iconBtn(`Remove ${we.exerciseName}`, '✕', () => void removeExercise(we)),
      ),
    ),
    c.prev.length
      ? h('ul', { class: 'prev' }, c.prev.map((p) =>
          h('li', null, h('b', null, fmtDate(p.startedAt)), ' ', p.sets.map((s) => fmtSet(ex, s)).join(' · ') || 'no sets')))
      : h('p', { class: 'sub' }, 'No previous sessions'),
    h('ol', { class: 'sets' }, c.sets.map((s, i) => {
      const text = [`${i + 1}. ${fmtSet(ex, s)}`, s.setType === 'warmup' ? h('em', null, ' warm-up') : null, s.note ? h('span', { class: 'sub' }, ` · ${s.note}`) : null];
      if (ro) return h('li', { class: 'set' }, h('span', { class: 'set-main' }, text));
      return h('li', { class: s.id === d.editingSetId ? 'set editing' : 'set' },
        h('button', {
          type: 'button',
          class: 'set-main',
          onclick: () => {
            state.drafts.set(we.id, {
              load: Math.abs(s.externalLoadKg),
              reps: s.reps ?? 0,
              dur: s.durationSeconds ?? 0,
              warmup: s.setType === 'warmup',
              ...(s.side ? { side: s.side } : {}),
              note: s.note ?? '',
              editingSetId: s.id,
            });
            void refresh();
          },
        }, text),
        h('button', { type: 'button', class: 'icon', 'aria-label': `Delete set ${i + 1}`, onclick: () => void deleteSet(s) }, '✕'),
      );
    })),
    ro ? (we.notes ? h('p', { class: 'sub' }, we.notes) : null) : [
      h('details', { class: 'note' }, h('summary', null, we.notes ? 'Exercise notes •' : 'Exercise notes'), exNotes),
      h('div', { class: 'draft' },
        ex.unilateral ? h('div', { class: 'draft-actions' }, sideBtn('left'), sideBtn('right')) : null,
        h('div', { class: 'steppers' }, steppers),
        h('details', { class: 'note' }, h('summary', null, 'Set note'), noteInput),
        h('div', { class: 'draft-actions' },
          warmBtn,
          editing ? h('button', { type: 'button', class: 'chip', onclick: () => { state.drafts.delete(we.id); void refresh(); } }, 'Cancel') : null,
        ),
        h('button', { type: 'button', class: 'done', onclick: () => void logSet(m, c, d) },
          editing ? `Update set ${editingIndex + 1}` : `Done · set ${c.sets.length + 1}`),
      ),
    ],
  );
}

function sessionCard(m: Model): HTMLElement {
  const w = m.workout;
  const bw = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '20', value: fmtNum(w.bodyweightKg), 'aria-label': 'Bodyweight this session (kg)' });
  bw.addEventListener('change', () => {
    const v = parseFloat(bw.value);
    if (!Number.isFinite(v) || v < 20 || v > 500) return void (bw.value = fmtNum(w.bodyweightKg));
    void db.put('workouts', db.touch({ ...w, bodyweightKg: roundKg(v) })).then(() => snack('Bodyweight updated for this session'));
  });
  const notes = h('textarea', { maxlength: '5000', rows: '3', 'aria-label': 'Workout notes', placeholder: 'Workout notes' }, w.notes);
  notes.addEventListener('change', () => void db.put('workouts', db.touch({ ...w, notes: notes.value.trim() })));
  return h('section', { class: 'card' },
    h('label', null, 'Bodyweight this session (kg) ', bw),
    notes,
  );
}

function render(m: Model): void {
  const y = window.scrollY;
  const w = m.workout;
  const running = w.status === 'in_progress';
  const elapsed = h('span', { class: 'elapsed' });
  const tick = (): void => {
    elapsed.textContent = running ? fmtClock((Date.now() - w.startedAt) / 1000) : `${fmtDate(w.startedAt)} · ${w.status.replace('_', ' ')}`;
  };
  tick();
  clearInterval(state.clock);
  state.clock = running ? window.setInterval(tick, 1000) : undefined;

  mount(app(),
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Back', onclick: () => leave() }, '‹'),
      h('div', { class: 'bar-title' }, h('strong', null, m.routineName), elapsed),
      running && !m.ro
        ? h('button', { type: 'button', class: 'primary small', onclick: () => void finish(m) }, 'Finish')
        : h('button', { type: 'button', class: 'secondary small', onclick: () => void showSummary(m) }, 'Summary'),
    ),
    m.cards.map((c, i) => renderCard(m, c, i)),
    m.ro ? (w.notes ? h('p', { class: 'card' }, w.notes) : null) : [
      h('button', { type: 'button', class: 'secondary block', onclick: () => void showPicker(m) }, '+ Add exercise'),
      sessionCard(m),
      running
        ? h('button', { type: 'button', class: 'link', onclick: () => void discard() }, 'Discard workout')
        : h('button', { type: 'button', class: 'link', onclick: () => void deleteWorkout() }, 'Delete workout'),
    ],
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
  await showSummary({ ...m, workout: done });
}

export async function showSummary(m: Model): Promise<void> {
  const w = m.workout;
  const prs = new Map<Id, Pr[]>();
  let volume = 0;
  for (const c of m.cards) {
    if (c.sets.length === 0) continue;
    const prior = (await exerciseSessions(c.ex.id, w.id)).filter((s) => s.startedAt < w.startedAt);
    prs.set(c.we.id, sessionPrsPerSide(c.ex, prior, { workoutId: w.id, startedAt: w.startedAt, bodyweightKg: w.bodyweightKg, sets: c.sets }));
    volume += volumeKg(c.ex, w.bodyweightKg, c.sets);
  }
  const working = m.cards.reduce((n, c) => n + c.sets.filter((s) => s.setType !== 'warmup').length, 0);
  const seconds = ((w.completedAt ?? Date.now()) - w.startedAt) / 1000;
  const allPrs = [...prs.values()].flat();
  mount(app(),
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Back to workout', onclick: () => (w.status === 'in_progress' ? void refresh() : leave()) }, '‹'),
      h('div', { class: 'bar-title' }, h('strong', null, w.status === 'completed' ? 'Workout summary' : 'Summary')),
    ),
    h('section', { class: 'card summary' },
      h('h2', null, `${fmtDate(w.startedAt)} · ${m.routineName}`),
      h('p', null, `${working} working sets · ${fmtClock(seconds)}${volume > 0 ? ` · volume ${fmtNum(volume)} kg` : ''} · bodyweight ${fmtNum(w.bodyweightKg)} kg`),
      allPrs.length ? h('p', { class: 'pr-line' }, `${allPrs.length} PR${allPrs.length > 1 ? 's' : ''} this session`) : h('p', { class: 'sub' }, 'No PRs this session'),
    ),
    m.cards.filter((c) => c.sets.length).map((c) =>
      h('section', { class: 'card' },
        h('h2', null, c.we.exerciseName),
        h('p', null, c.sets.map((s) => fmtSet(c.ex, s)).join(' · ')),
        (prs.get(c.we.id) ?? []).map((p) => h('p', { class: 'pr-line' }, `PR · ${p.label}`)),
        c.we.notes ? h('p', { class: 'sub' }, c.we.notes) : null,
      )),
    w.notes ? h('section', { class: 'card' }, h('h2', null, 'Notes'), h('p', null, w.notes)) : null,
    h('button', { type: 'button', class: 'primary block', onclick: () => leave() }, 'Done'),
  );
}

async function discard(): Promise<void> {
  if (!confirm('Discard this workout? Logged sets stay in your data but the workout is marked abandoned.')) return;
  await endRest();
  const w = await db.get('workouts', state.id);
  if (w) await db.put('workouts', db.touch({ ...w, status: 'abandoned' as const }));
  leave();
}

async function deleteWorkout(): Promise<void> {
  if (!confirm('Delete this workout? It disappears from history and PRs.')) return;
  const w = await db.get('workouts', state.id);
  if (w) await db.put('workouts', db.touch({ ...w, deletedAt: Date.now() }));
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
  const index = buildIndex(exercises, (e) => e.name);
  const search = h('input', { type: 'search', placeholder: 'Search exercises', 'aria-label': 'Search exercises', autocomplete: 'off' });
  const list = h('ul', { class: 'picker' });
  const name = h('input', { type: 'text', maxlength: '80', placeholder: 'New exercise name', 'aria-label': 'New exercise name' });
  const renderList = (): void => {
    const shown = fuzzy(index, search.value);
    if (shown.length === 0) return mount(list, h('li', { class: 'sub' }, 'No matching exercises. Create it below.'));
    mount(list, ...shown.map((e) =>
      h('li', null, h('button', { type: 'button', class: 'secondary block', onclick: () => void addExercise(m, e) }, e.name))));
  };
  search.addEventListener('input', () => {
    renderList();
    name.value = search.value.trim();
  });
  // Enter adds the best match, so "pull" + Enter is two taps.
  search.addEventListener('keydown', (ev) => {
    const top = ev.key === 'Enter' ? fuzzy(index, search.value)[0] : undefined;
    if (top && search.value.trim()) void addExercise(m, top);
  });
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
    search,
    list,
    h('section', { class: 'card' },
      h('h2', null, 'New exercise'),
      name, mode,
      h('label', { class: 'check' }, reps, ' Track reps'),
      h('label', { class: 'check' }, dur, ' Track time'),
      h('button', { type: 'button', class: 'primary block', onclick: () => void create() }, 'Create and add'),
    ),
  );
  renderList();
  window.scrollTo(0, 0);
  search.focus();
}

export async function showWorkout(id: Id, onExit: () => void): Promise<void> {
  if (state.id !== id) {
    state.drafts.clear();
    state.prevCache.clear();
  }
  state.id = id;
  state.onExit = onExit;
  setNavVisible(false);
  const m = await loadModel();
  if (m.workout.status === 'in_progress' && !m.ro) void acquireLock();
  render(m);
}
