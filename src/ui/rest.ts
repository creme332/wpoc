import * as db from '../storage/db.ts';
import { byId, h, mount } from './dom.ts';
import type { Id } from '../domain/types.ts';
import { fmtClock } from '../domain/units.ts';

interface Active {
  setId: Id;
  start: number;
  target: number;
  timer: number;
  buzzed: boolean;
  alarm?: number;
}
let active: Active | null = null;
let audio: AudioContext | null = null;
const BEEP_KEY = 'restBeep';
const ALARM_REPEAT_MS = 2000;

/** Device-local preference; on by default. */
export function beepEnabled(): boolean {
  try {
    return localStorage.getItem(BEEP_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setBeepEnabled(on: boolean): void {
  try {
    localStorage.setItem(BEEP_KEY, on ? 'on' : 'off');
  } catch {
    /* preference just won't persist */
  }
}

/** Create/resume the AudioContext; must run inside a user gesture (set tap) for iOS to allow later beeps. */
function unlockAudio(): void {
  if (!beepEnabled()) return;
  try {
    // iOS 17+: 'playback' uses media volume and ignores the silent switch.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null;
  }
}

/** Three short beeps; repeated until the rest is dismissed. iOS Safari has no navigator.vibrate, so sound is the reliable cue. */
function beep(): void {
  if (!audio || !beepEnabled()) return;
  const ctx = audio;
  for (let i = 0; i < 3; i++) {
    const t = ctx.currentTime + i * 0.25;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    // Square wave at ~2 kHz at full gain: loudest/most audible output a phone speaker can make.
    osc.type = 'square';
    osc.frequency.value = 2000;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(1, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}

function clearTimers(a: Active): void {
  clearInterval(a.timer);
  clearInterval(a.alarm);
}

/** Writes rest end only for timers that were actually used. */
export async function endRest(): Promise<void> {
  if (!active) return;
  const a = active;
  active = null;
  clearTimers(a);
  byId('rest').hidden = true;
  const set = await db.get('sets', a.setId);
  if (set && set.deletedAt === undefined) await db.put('sets', db.touch({ ...set, restEndedAt: Date.now() }));
}

/** Drops the timer without recording anything (used when its set is undone). */
export function cancelRest(setId: Id): void {
  if (active?.setId !== setId) return;
  clearTimers(active);
  active = null;
  byId('rest').hidden = true;
}

export async function startRest(setId: Id, targetSeconds: number, start: number): Promise<void> {
  unlockAudio();
  await endRest();
  const bar = byId('rest');
  const label = h('span', { class: 'rest-time' });
  const btn = h('button', { type: 'button', onclick: () => void endRest() }, 'Skip');
  mount(bar, label, btn);
  bar.classList.remove('done');
  bar.hidden = false;
  const tick = (): void => {
    if (!active) return;
    const elapsed = (Date.now() - active.start) / 1000;
    label.textContent = `Rest ${fmtClock(elapsed)} / ${fmtClock(active.target)}`;
    if (elapsed >= active.target && !active.buzzed) {
      active.buzzed = true;
      bar.classList.add('done');
      btn.textContent = 'Done';
      navigator.vibrate?.([200, 100, 200]);
      beep();
      active.alarm = window.setInterval(beep, ALARM_REPEAT_MS);
    }
  };
  active = { setId, start, target: targetSeconds, timer: window.setInterval(tick, 250), buzzed: false };
  tick();
}
