export interface DayCell {
  /** Local date, YYYY-MM-DD. */
  date: string;
  day: number;
  inMonth: boolean;
  /** Ids of workouts started on this local day, oldest first. */
  ids: string[];
}

const pad = (n: number): string => String(n).padStart(2, '0');
export const localDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Monday-first grid of whole weeks covering `month` (0-based). Workouts are bucketed by local day. */
export function monthGrid(year: number, month: number, workouts: { id: string; startedAt: number }[]): DayCell[][] {
  const byDay = new Map<string, string[]>();
  for (const w of [...workouts].sort((a, b) => a.startedAt - b.startedAt)) {
    const k = localDate(new Date(w.startedAt));
    byDay.set(k, [...(byDay.get(k) ?? []), w.id]);
  }
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const total = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  const weeks: DayCell[][] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(year, month, 1 - lead + i);
    const date = localDate(d);
    (weeks[Math.floor(i / 7)] ??= []).push({ date, day: d.getDate(), inMonth: d.getMonth() === month, ids: byDay.get(date) ?? [] });
  }
  return weeks;
}
