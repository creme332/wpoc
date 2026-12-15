import * as db from '../../storage/db.ts';
import { byId, h, mount, snack } from '../dom.ts';
import { EXERCISE_GROUPS, exerciseGroup } from '../../domain/logic.ts';
import { buildIndex, search as fuzzy } from '../../domain/search.ts';
import { live } from '../../services/sessions.ts';
import { newExercise } from '../../services/seed.ts';
import type { Exercise, Id, LoadMode, Prescription, Routine, RoutineExercise } from '../../domain/types.ts';
import { fmtNum } from '../../domain/units.ts';
import { startWorkout } from './home.ts';

const app = (): HTMLElement => byId('app');
const header = (title: string, back: () => void, right?: HTMLElement): HTMLElement =>
  h('header', { class: 'bar' },
    h('button', { type: 'button', class: 'icon', 'aria-label': 'Back', onclick: back }, '‹'),
    h('div', { class: 'bar-title' }, h('strong', null, title)),
    right ?? null,
  );

export async function showRoutines(): Promise<void> {
  const [routines, res, exercises] = await Promise.all([db.getAll('routines'), db.getAll('routineExercises'), db.getAll('exercises')]);
  const exName = new Map(exercises.map((e) => [e.id, e.name]));
  mount(app(),
    h('h2', null, 'Routines'),
    live(routines).map((r) => {
      const rows = live(res).filter((x) => x.routineId === r.id).sort((a, b) => a.order - b.order);
      return h('section', { class: 'card' },
        h('h2', null, r.name),
        h('p', { class: 'sub' }, rows.map((x) => exName.get(x.exerciseId) ?? '?').join(' · ') || 'No exercises'),
        h('div', { class: 'draft-actions' },
          h('button', { type: 'button', class: 'primary', onclick: () => void startWorkout({ routineId: r.id }) }, 'Start'),
          h('button', { type: 'button', class: 'secondary', onclick: () => void editRoutine(r.id) }, 'Edit'),
          h('button', { type: 'button', class: 'secondary', onclick: () => void deleteRoutine(r, rows) }, 'Delete'),
        ),
      );
    }),
    h('button', { type: 'button', class: 'secondary block', onclick: () => void editRoutine() }, '+ New routine'),
    h('button', { type: 'button', class: 'secondary block', onclick: () => void showExercises() }, 'Exercise library'),
  );
}

async function deleteRoutine(r: Routine, rows: RoutineExercise[]): Promise<void> {
  if (!confirm(`Delete routine "${r.name}"? Past workouts keep their own copy of the prescription.`)) return;
  const now = Date.now();
  await db.putMany([
    { store: 'routines', value: { ...r, deletedAt: now, updatedAt: now } },
    ...rows.map((x) => ({ store: 'routineExercises' as const, value: { ...x, deletedAt: now, updatedAt: now } })),
  ]);
  await showRoutines();
}

interface Row {
  exerciseId: Id;
  existingId?: Id;
  plannedSets: string;
  repMin: string;
  repMax: string;
  rpe: string;
  loadKg: string;
  rest: string;
  group: string;
  notes: string;
}

const str = (n: number | undefined): string => (n === undefined ? '' : fmtNum(n));
/** '' -> undefined, number -> number, junk -> null (invalid) */
function parse(s: string, min: number, max: number): number | undefined | null {
  if (s.trim() === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

async function editRoutine(id?: Id): Promise<void> {
  const exercises = live(await db.getAll('exercises')).filter((e) => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
  const exMap = new Map((await db.getAll('exercises')).map((e) => [e.id, e]));
  const routine = id ? await db.get('routines', id) : undefined;
  const existing = id ? live(await db.getByIndex('routineExercises', 'routineId', id)).sort((a, b) => a.order - b.order) : [];
  const model = {
    name: routine?.name ?? '',
    rows: existing.map<Row>((r) => ({
      exerciseId: r.exerciseId, existingId: r.id,
      plannedSets: str(r.plannedSets), repMin: str(r.repMin), repMax: str(r.repMax), rpe: str(r.targetRpe),
      loadKg: str(r.targetLoadKg), rest: str(r.targetRestSeconds), group: r.supersetGroup ?? '', notes: r.notes,
    })),
  };

  const field = (label: string, get: () => string, set: (v: string) => void, wide = false): HTMLElement => {
    const input = h('input', { type: wide ? 'text' : 'number', inputmode: wide ? 'text' : 'decimal', step: 'any', maxlength: wide ? '8' : null, value: get(), 'aria-label': label });
    input.addEventListener('input', () => set(input.value));
    return h('label', { class: 'field' }, h('span', { class: 'lbl' }, label), input);
  };

  const render = (): void => {
    const nameInput = h('input', { type: 'text', maxlength: '80', placeholder: 'Routine name', 'aria-label': 'Routine name', value: model.name });
    nameInput.addEventListener('input', () => (model.name = nameInput.value));
    const addSel = h('select', { 'aria-label': 'Add exercise' },
      h('option', { value: '' }, '+ Add exercise…'),
      exercises.map((e) => h('option', { value: e.id }, e.name)));
    addSel.addEventListener('change', () => {
      if (!addSel.value) return;
      model.rows.push({ exerciseId: addSel.value, plannedSets: '3', repMin: '', repMax: '', rpe: '', loadKg: '', rest: '120', group: '', notes: '' });
      render();
    });
    mount(app(),
      header(id ? 'Edit routine' : 'New routine', () => void showRoutines()),
      nameInput,
      model.rows.map((row, i) => {
        const ex = exMap.get(row.exerciseId);
        const timed = ex ? ex.tracks.duration && !ex.tracks.reps : false;
        const swap = (to: number): void => {
          const other = model.rows[to];
          if (!other) return;
          model.rows[to] = row;
          model.rows[i] = other;
          render();
        };
        return h('section', { class: 'card' },
          h('div', { class: 'card-head' },
            h('h2', null, ex?.name ?? 'Unknown exercise'),
            h('div', { class: 'row-actions' },
              h('button', { type: 'button', class: 'icon', 'aria-label': 'Move up', onclick: () => swap(i - 1) }, '↑'),
              h('button', { type: 'button', class: 'icon', 'aria-label': 'Move down', onclick: () => swap(i + 1) }, '↓'),
              h('button', { type: 'button', class: 'icon', 'aria-label': 'Remove', onclick: () => { model.rows.splice(i, 1); render(); } }, '✕'),
            ),
          ),
          h('div', { class: 'grid2' },
            field('Sets', () => row.plannedSets, (v) => (row.plannedSets = v)),
            field(timed ? 'Seconds min' : 'Reps min', () => row.repMin, (v) => (row.repMin = v)),
            field(timed ? 'Seconds max' : 'Reps max', () => row.repMax, (v) => (row.repMax = v)),
            field('Target RPE', () => row.rpe, (v) => (row.rpe = v)),
            field('Target load (kg)', () => row.loadKg, (v) => (row.loadKg = v)),
            field('Rest (s)', () => row.rest, (v) => (row.rest = v)),
            field('Superset group', () => row.group, (v) => (row.group = v.toUpperCase()), true),
          ),
          field('Notes', () => row.notes, (v) => (row.notes = v), true),
        );
      }),
      addSel,
      h('button', { type: 'button', class: 'primary block', onclick: () => void save() }, 'Save routine'),
    );
  };

  const save = async (): Promise<void> => {
    const name = model.name.trim();
    if (!name) return snack('Give the routine a name');
    if (model.rows.length === 0) return snack('Add at least one exercise');
    const now = Date.now();
    const rid = id ?? db.uuid();
    const records: RoutineExercise[] = [];
    for (const [order, row] of model.rows.entries()) {
      const nums = {
        plannedSets: parse(row.plannedSets, 0, 100), repMin: parse(row.repMin, 0, 10_000), repMax: parse(row.repMax, 0, 10_000),
        targetRpe: parse(row.rpe, 0, 10), targetLoadKg: parse(row.loadKg, -1000, 1000), targetRestSeconds: parse(row.rest, 0, 7200),
      };
      if (Object.values(nums).includes(null)) return snack(`Check the numbers for ${exMap.get(row.exerciseId)?.name ?? 'an exercise'}`);
      const p: Prescription = {};
      for (const [k, v] of Object.entries(nums)) if (v !== undefined && v !== null) (p as Record<string, number>)[k] = v;
      if (row.group.trim()) p.supersetGroup = row.group.trim().slice(0, 8);
      records.push({ id: row.existingId ?? db.uuid(), updatedAt: now, routineId: rid, exerciseId: row.exerciseId, order, notes: row.notes.trim(), ...p });
    }
    const keep = new Set(records.map((r) => r.id));
    const removed = existing.filter((r) => !keep.has(r.id)).map((r) => ({ ...r, deletedAt: now, updatedAt: now }));
    await db.putMany([
      { store: 'routines', value: { id: rid, updatedAt: now, name, notes: routine?.notes ?? '' } },
      ...records.map((value) => ({ store: 'routineExercises' as const, value })),
      ...removed.map((value) => ({ store: 'routineExercises' as const, value })),
    ]);
    snack('Routine saved');
    await showRoutines();
  };
  render();
}

export async function showExercises(): Promise<void> {
  const exercises = live(await db.getAll('exercises')).sort((a, b) => a.name.localeCompare(b.name));
  const index = buildIndex(exercises, (e) => e.name);
  const list = h('div');
  const search = h('input', { type: 'search', placeholder: 'Search exercises', 'aria-label': 'Search exercises' });
  const render = (): void => {
    const shown = fuzzy(index, search.value);
    if (shown.length === 0) return mount(list, h('p', { class: 'sub' }, 'No matching exercises'));
    mount(list, ...EXERCISE_GROUPS.map((g) => {
      const items = shown.filter((e) => exerciseGroup(e) === g);
      if (items.length === 0) return null;
      return h('section', null,
        h('h2', { class: 'sub' }, `${g} (${items.length})`),
        h('ul', { class: 'picker' }, items.map((e) =>
          h('li', null, h('button', { type: 'button', class: 'secondary block', onclick: () => void editExercise(e.id) }, e.name)))));
    }));
  };
  search.addEventListener('input', render);
  mount(app(),
    header('Exercise library', () => void showRoutines(),
      h('button', { type: 'button', class: 'primary', onclick: () => void editExercise() }, '+ New')),
    search,
    list,
  );
  render();
  window.scrollTo(0, 0); // keep the search box in view; scroll position carries over from the previous screen
}

async function editExercise(id?: Id): Promise<void> {
  const ex = id ? await db.get('exercises', id) : undefined;
  const name = h('input', { type: 'text', maxlength: '80', value: ex?.name ?? '', 'aria-label': 'Exercise name' });
  const mode = h('select', { 'aria-label': 'Load type', value: ex?.loadMode ?? 'added' },
    h('option', { value: 'added' }, 'Added weight'),
    h('option', { value: 'assisted' }, 'Assisted (band / machine)'),
    h('option', { value: 'none' }, 'No external load'));
  const reps = h('input', { type: 'checkbox', checked: ex?.tracks.reps ?? true });
  const dur = h('input', { type: 'checkbox', checked: ex?.tracks.duration ?? false });
  const bwRel = h('input', { type: 'checkbox', checked: ex?.bodyweightRelevant ?? true });
  const arch = h('input', { type: 'checkbox', checked: ex?.archived ?? false });
  const inc = h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: fmtNum(ex?.incrementKg ?? 1.25), 'aria-label': 'Increment (kg)' });
  const notes = h('textarea', { maxlength: '2000', rows: '3', 'aria-label': 'Notes' }, ex?.notes ?? '');
  const save = async (): Promise<void> => {
    const n = name.value.trim();
    const step = Number(inc.value);
    if (!n) return snack('Give the exercise a name');
    if (!reps.checked && !dur.checked) return snack('Track reps, time, or both');
    if (!(step > 0 && step <= 100)) return snack('Increment must be between 0 and 100 kg');
    const loadMode = mode.value as LoadMode;
    const base: Exercise = ex ?? newExercise({ name: n, loadMode, bodyweightRelevant: bwRel.checked, reps: reps.checked, duration: dur.checked });
    await db.put('exercises', db.touch({
      ...base, name: n, notes: notes.value.trim(), loadMode, archived: arch.checked, bodyweightRelevant: bwRel.checked, incrementKg: step,
      tracks: { load: loadMode !== 'none', reps: reps.checked, duration: dur.checked },
    }));
    snack('Exercise saved');
    await showExercises();
  };
  mount(app(),
    header(ex ? 'Edit exercise' : 'New exercise', () => void showExercises()),
    h('section', { class: 'card' },
      name, mode,
      h('label', { class: 'check' }, reps, ' Track reps'),
      h('label', { class: 'check' }, dur, ' Track time'),
      h('label', { class: 'check' }, bwRel, ' Moves bodyweight (counts toward total load)'),
      h('label', { class: 'check' }, arch, ' Archived (hidden from pickers, history kept)'),
      h('label', null, 'Step size (kg) ', inc),
      notes,
      ex ? h('p', { class: 'sub' }, 'Changing these settings does not rewrite past sets.') : null,
      h('button', { type: 'button', class: 'primary block', onclick: () => void save() }, 'Save'),
    ),
  );
}

