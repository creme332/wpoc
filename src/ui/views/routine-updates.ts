import { byId, h, mount, snack } from '../dom.ts';
import { go } from '../nav.ts';
import { applyRoutineUpdate, dismissRoutineUpdate, pendingRoutineUpdates } from '../../services/routine-updates.ts';

/** Lists shipped changes to built-in routines; the user applies or declines each one. */
export async function showRoutineUpdates(): Promise<void> {
  const updates = await pendingRoutineUpdates();
  if (updates.length === 0) return go('train');
  const settle = (action: Promise<void>, done: string): void =>
    void action.then(() => {
      snack(done);
      return showRoutineUpdates();
    }).catch((e) => snack(`Routine update failed: ${e instanceof Error ? e.message : String(e)}`));

  mount(byId('app'),
    h('header', { class: 'bar' },
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Back', onclick: () => go('train') }, '‹'),
      h('div', { class: 'bar-title' }, h('strong', null, 'Routine updates'))),
    h('p', { class: 'sub' }, 'Your target weights and past workouts are kept.'),
    updates.map((u) =>
      h('section', { class: 'card' },
        h('h2', null, u.name),
        h('ul', null, u.changes.map((c) => h('li', null, c))),
        h('div', { class: 'draft-actions' },
          h('button', { type: 'button', class: 'primary', onclick: () => settle(applyRoutineUpdate(u.name), `${u.name} updated`) }, 'Apply'),
          h('button', { type: 'button', class: 'secondary', onclick: () => settle(dismissRoutineUpdate(u), `${u.name} left as it is`) }, 'Keep mine')))),
  );
  window.scrollTo(0, 0);
}
