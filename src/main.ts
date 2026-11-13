import * as db from './db.ts';
import { byId, snack } from './dom.ts';
import { seedIfEmpty } from './seed.ts';
import { showHome } from './views/home.ts';
import { showWorkout } from './views/workout.ts';

function reportError(e: unknown): void {
  snack(`Error: ${e instanceof Error ? e.message : String(e)}`, undefined, undefined, 15_000);
}
window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
window.addEventListener('error', (e) => reportError(e.error ?? e.message));

async function boot(): Promise<void> {
  byId('app');
  await db.open();
  await seedIfEmpty();
  void navigator.storage?.persist?.();
  if ('serviceWorker' in navigator) void navigator.serviceWorker.register('sw.js').catch(reportError);

  const current = (await db.getAll('workouts')).find((w) => w.deletedAt === undefined && w.status === 'in_progress');
  if (current) await showWorkout(current.id, () => void showHome());
  else await showHome();
}

boot().catch(reportError);
