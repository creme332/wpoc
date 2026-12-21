import { serializeBackup } from '../format/backup.ts';
import { bodyweightCsv, setsCsv } from '../format/csv.ts';
import * as db from '../storage/db.ts';
import { localDate } from '../domain/logic.ts';

export const buildBackup = async (): Promise<string> => serializeBackup(await db.readAll(), Date.now());

/** Share (Android share sheet) or download a file. Returns false if the user cancelled. */
export async function deliverFile(name: string, mime: string, text: string): Promise<boolean> {
  const file = new File([text], name, { type: mime });
  // Share sheet on phones; a plain download on desktop, where the share sheet is just friction.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Fall through to a download. Chrome on Android rejects .json with NotAllowedError even though
      // canShare() said yes, and a second share from one tap (CSV export) is refused as well.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

export async function exportBackup(): Promise<boolean> {
  const ok = await deliverFile(`workout-backup-${localDate()}.json`, 'application/json', await buildBackup());
  if (ok) await db.setMeta('lastBackupAt', Date.now());
  return ok;
}

export async function exportCsv(): Promise<boolean> {
  const stores = await db.readAll();
  const day = localDate();
  const a = await deliverFile(`workout-sets-${day}.csv`, 'text/csv', setsCsv(stores));
  if (!a) return false;
  return deliverFile(`workout-bodyweight-${day}.csv`, 'text/csv', bodyweightCsv(stores));
}
