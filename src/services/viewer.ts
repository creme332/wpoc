import { BackupError, MAX_BACKUP_BYTES, parseBackup } from '../format/backup.ts';
import * as db from '../storage/db.ts';
import { loadHandle, saveHandle } from '../storage/snapshots.ts';

interface FileHandleLike {
  name: string;
  getFile(): Promise<File>;
  requestPermission?(o: { mode: 'read' }): Promise<string>;
}
type Picker = (o: { types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileHandleLike[]>;

let sourceName = '';

/** Observer: the UI shell subscribes to react when viewer mode starts or ends. */
export type ViewerMode = 'viewer' | 'normal';
let listener: ((mode: ViewerMode) => void) | undefined;
export function onViewerChange(cb: (mode: ViewerMode) => void): void {
  listener = cb;
}
export const viewerSource = (): string => sourceName;

async function load(file: File, name: string): Promise<void> {
  if (file.size > MAX_BACKUP_BYTES) throw new BackupError('File is too large to be a backup');
  db.setViewer(parseBackup(await file.text()));
  sourceName = name;
  listener?.('viewer');
}

function pickWithInput(): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => resolve(input.files?.[0]));
    input.addEventListener('cancel', () => resolve(undefined));
    input.click();
  });
}

/** Open a backup file read-only. Remembers the file handle where the browser supports it. */
export async function openViewer(): Promise<void> {
  const picker = (window as unknown as { showOpenFilePicker?: Picker }).showOpenFilePicker;
  if (picker) {
    let handles: FileHandleLike[];
    try {
      handles = await picker({ types: [{ description: 'Workout backup', accept: { 'application/json': ['.json'] } }] });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      throw e;
    }
    const handle = handles[0];
    if (!handle) return;
    await saveHandle(handle);
    return load(await handle.getFile(), handle.name);
  }
  const file = await pickWithInput();
  if (file) await load(file, file.name);
}

export async function canRefreshViewer(): Promise<boolean> {
  try {
    return (await loadHandle()) !== undefined;
  } catch {
    return false;
  }
}

/** Re-read the remembered backup file (e.g. after Drive/Syncthing delivered a newer one). */
export async function refreshViewer(): Promise<void> {
  const handle = (await loadHandle()) as FileHandleLike | undefined;
  if (!handle) return openViewer();
  if ((await handle.requestPermission?.({ mode: 'read' })) === 'denied') throw new Error('Permission to read the file was denied');
  await load(await handle.getFile(), handle.name);
}

export async function exitViewer(): Promise<void> {
  db.setViewer(null);
  sourceName = '';
  listener?.('normal');
}
