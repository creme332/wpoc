import { type Stores } from '../../domain/types.ts';
import { SCHEMA_VERSION } from '../../format/backup.ts';
import * as db from '../../storage/db.ts';
import { byId, h, mount, snack } from '../dom.ts';
import { exportBackup, exportCsv } from '../../services/export.ts';
import { applyImport, readBackupFile } from '../../services/importer.ts';
import { fmtDate } from '../../domain/logic.ts';
import { beepEnabled, setBeepEnabled } from '../rest.ts';
import { listSnapshots, restoreSnapshot, takeSnapshot } from '../../storage/snapshots.ts';
import { canRefreshViewer, exitViewer, openViewer, refreshViewer, viewerSource } from '../../services/viewer.ts';

const live = <T extends { deletedAt?: number }>(xs: T[]): T[] => xs.filter((x) => x.deletedAt === undefined);
const fail = (e: unknown): void => snack(e instanceof Error ? e.message : String(e), undefined, undefined, 10_000);
const stamp = (t: number): string => `${fmtDate(t)} ${new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;

export async function showSettings(): Promise<void> {
  const app = byId('app');
  if (db.inViewer()) {
    return mount(app,
      h('section', { class: 'banner' },
        h('p', null, `Viewing backup: ${viewerSource()}`),
        h('p', { class: 'sub' }, 'Read-only. Your own data on this device is untouched.'),
        (await canRefreshViewer()) ? h('button', { type: 'button', class: 'secondary', onclick: () => void refreshViewer().catch(fail) }, 'Reload file') : null,
        h('button', { type: 'button', class: 'secondary', onclick: () => void openViewer().catch(fail) }, 'Open another file'),
        h('button', { type: 'button', class: 'primary', onclick: () => void exitViewer() }, 'Exit viewer'),
      ),
      h('button', { type: 'button', class: 'secondary block', onclick: () => void exportCsv().catch(fail) }, 'Export CSV (sets + bodyweight)'),
    );
  }

  const [lastBackupAt, snapshots, persisted] = await Promise.all([
    db.getMeta<number | null>('lastBackupAt', null),
    listSnapshots(),
    navigator.storage?.persisted?.() ?? Promise.resolve(false),
  ]);

  const importBox = h('div');
  const pick = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Choose backup file' });
  pick.addEventListener('change', () => {
    const file = pick.files?.[0];
    if (!file) return;
    readBackupFile(file).then((stores) => showPreview(stores, file.name), (e) => {
      mount(importBox, h('p', { class: 'error' }, `Cannot import: ${e instanceof Error ? e.message : String(e)}`));
    }).catch(fail);
  });

  const showPreview = (stores: Stores, name: string): void => {
    const workouts = live(stores.workouts);
    const first = workouts.reduce((m, w) => Math.min(m, w.startedAt), Infinity);
    const run = (mode: 'merge' | 'replace'): void => {
      if (mode === 'replace' && !confirm('Replace ALL data on this device with this file? A safety snapshot is taken first.')) return;
      void applyImport(stores, mode).then((r) => {
        snack(mode === 'merge' ? `Merged: ${r.added} new, ${r.updated} updated, ${r.skipped} unchanged` : 'Data replaced');
        return showSettings();
      }, fail);
    };
    mount(importBox,
      h('p', null, `${name}: ${workouts.length} workouts, ${live(stores.sets).length} sets, ${live(stores.exercises).length} exercises`
        + (Number.isFinite(first) ? `, since ${fmtDate(first)}` : '')),
      h('div', { class: 'draft-actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => run('merge') }, 'Merge (recommended)'),
        h('button', { type: 'button', class: 'secondary', onclick: () => run('replace') }, 'Replace everything'),
      ),
      h('p', { class: 'sub' }, 'Merge keeps the newest version of every record and never creates duplicates.'),
    );
  };

  mount(app,
    h('section', { class: 'banner' },
      h('p', null, 'Your data exists only on this device until you export a backup.'),
      h('p', { class: 'sub' }, `${lastBackupAt === null ? 'Last backup: never' : `Last backup: ${stamp(lastBackupAt)}`} · browser storage ${persisted ? 'is protected from automatic cleanup' : 'may be cleared by the browser'}`),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Rest timer'),
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: beepEnabled(), onchange: (e) => setBeepEnabled((e.target as HTMLInputElement).checked) }),
        'Beep when rest is over'),
      h('p', { class: 'sub' }, 'Stored on this device only. Vibration is always on where the browser supports it.'),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Backup'),
      h('button', { type: 'button', class: 'primary block', onclick: () => void exportBackup().then((ok) => (ok ? showSettings() : undefined), fail) }, 'Export backup (JSON)'),
      h('button', { type: 'button', class: 'secondary block', onclick: () => void exportCsv().catch(fail) }, 'Export CSV (sets + bodyweight)'),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Restore from a backup file'),
      pick,
      importBox,
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Safety snapshots'),
      h('p', { class: 'sub' }, 'Automatic local copies (daily and before imports). They protect against app bugs and bad imports, not against clearing site data or losing the phone: only exported backups do.'),
      h('ul', { class: 'history' }, snapshots.map((s) =>
        h('li', { class: 'set' },
          h('span', { class: 'set-main' }, `${stamp(s.id)} · ${s.reason}`),
          h('button', {
            type: 'button', class: 'chip',
            onclick: () => { if (confirm(`Restore the snapshot from ${stamp(s.id)}? Current data is snapshotted first.`)) void restoreSnapshot(s.id).then(() => { snack('Snapshot restored'); return showSettings(); }, fail); },
          }, 'Restore')))),
      h('button', { type: 'button', class: 'secondary block', onclick: () => void takeSnapshot('manual').then(showSettings, fail) }, 'Take snapshot now'),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'View a backup (read-only)'),
      h('p', { class: 'sub' }, 'Browse history, PRs and charts from a backup file without touching your data here. Handy on desktop.'),
      h('button', { type: 'button', class: 'secondary block', onclick: () => void openViewer().catch(fail) }, 'Open backup file'),
    ),
    h('p', { class: 'sub center' }, `Backup format v${SCHEMA_VERSION}`),
  );
}
