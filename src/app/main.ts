import * as db from '../storage/db.ts';
import { byId, h, mount, snack } from '../ui/dom.ts';
import { go, register, setNavItems } from '../ui/nav.ts';
import { seedDefaults } from '../services/seed.ts';
import { dailySnapshot } from '../storage/snapshots.ts';
import { showBody } from '../ui/views/body.ts';
import { showHistory } from '../ui/views/history.ts';
import { showHome } from '../ui/views/home.ts';
import { showRoutines } from '../ui/views/routines.ts';
import { showSettings } from '../ui/views/settings.ts';
import { ensureSchema } from '../services/upgrade.ts';
import { onViewerChange } from '../services/viewer.ts';
import { showWorkout } from '../ui/views/workout.ts';

// Viewer mode swaps the available tabs; the service only announces the change.
onViewerChange((mode) => {
  setNavItems(mode === 'viewer' ? ['history', 'body', 'settings'] : 'all');
  go(mode === 'viewer' ? 'history' : 'train');
});

function reportError(e: unknown): void {
  snack(`Error: ${e instanceof Error ? e.message : String(e)}`, undefined, undefined, 15_000);
}
window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
window.addEventListener('error', (e) => reportError(e.error ?? e.message));

function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  const hadController = navigator.serviceWorker.controller !== null;
  const offer = (worker: ServiceWorker): void =>
    snack('Update available', 'Reload', () => worker.postMessage('skipWaiting'), 60_000);
  void navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && hadController) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });
  }, reportError);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // first install: nothing to reload
    reloading = true;
    location.reload(); // an in-progress workout resumes automatically
  });
}

/** Replaces the app with a message: used when it is not safe to read or write the stored data. */
function blockApp(title: string, detail: string): void {
  mount(byId('app'), h('section', { class: 'card' }, h('h2', null, title), h('p', { class: 'sub' }, detail), h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, 'Reload')));
}
const UPDATE_NEEDED = 'Your data was saved by a newer version of this app. Nothing has been changed. Reload to get the update.';

window.addEventListener('db-superseded', () =>
  snack('App was updated in another tab', 'Reload', () => location.reload(), 60_000));

async function boot(): Promise<void> {
  byId('app');
  register('train', showHome);
  register('routines', showRoutines);
  register('history', () => showHistory());
  register('body', showBody);
  register('settings', showSettings);

  try {
    await db.open();
  } catch (e) {
    if (e instanceof DOMException && e.name === 'VersionError') {
      registerServiceWorker();
      return blockApp('Update needed', UPDATE_NEEDED);
    }
    throw e;
  }
  let check;
  try {
    check = await ensureSchema();
  } catch (e) {
    registerServiceWorker();
    return blockApp('Could not upgrade your data', `${e instanceof Error ? e.message : String(e)}. Your data is unchanged; a snapshot was taken first.`);
  }
  if (check === 'newer') {
    registerServiceWorker();
    return blockApp('Update needed', UPDATE_NEEDED);
  }
  await seedDefaults();
  void navigator.storage?.persist?.();
  registerServiceWorker();
  void dailySnapshot().catch(reportError);

  const current = (await db.getAll('workouts')).find((w) => w.deletedAt === undefined && w.status === 'in_progress');
  if (current) await showWorkout(current.id, () => go('train'));
  else go('train');
}

boot().catch(reportError);
