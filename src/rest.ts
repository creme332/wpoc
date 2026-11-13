import * as db from './db.ts';
import { byId, h, mount } from './dom.ts';
import type { Id } from './types.ts';
import { fmtClock } from './units.ts';

interface Active {
  setId: Id;
  start: number;
  target: number;
  timer: number;
  buzzed: boolean;
}
let active: Active | null = null;

/** Writes rest end only for timers that were actually used. */
export async function endRest(): Promise<void> {
  if (!active) return;
  const a = active;
  active = null;
  clearInterval(a.timer);
  byId('rest').hidden = true;
  const set = await db.get('sets', a.setId);
  if (set && set.deletedAt === undefined) await db.put('sets', db.touch({ ...set, restEndedAt: Date.now() }));
}

/** Drops the timer without recording anything (used when its set is undone). */
export function cancelRest(setId: Id): void {
  if (active?.setId !== setId) return;
  clearInterval(active.timer);
  active = null;
  byId('rest').hidden = true;
}

export async function startRest(setId: Id, targetSeconds: number, start: number): Promise<void> {
  await endRest();
  const bar = byId('rest');
  const label = h('span', { class: 'rest-time' });
  mount(bar, label, h('button', { type: 'button', onclick: () => void endRest() }, 'Skip'));
  bar.classList.remove('done');
  bar.hidden = false;
  const tick = (): void => {
    if (!active) return;
    const elapsed = (Date.now() - active.start) / 1000;
    label.textContent = `Rest ${fmtClock(elapsed)} / ${fmtClock(active.target)}`;
    if (elapsed >= active.target && !active.buzzed) {
      active.buzzed = true;
      bar.classList.add('done');
      navigator.vibrate?.([200, 100, 200]);
    }
  };
  active = { setId, start, target: targetSeconds, timer: window.setInterval(tick, 250), buzzed: false };
  tick();
}
