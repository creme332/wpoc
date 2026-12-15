import { deleteBodyweight, saveBodyweight, validKg } from '../../services/bodyweight.ts';
import { lineChart } from '../chart.ts';
import * as db from '../../storage/db.ts';
import { byId, h, mount, snack } from '../dom.ts';
import { localDate } from '../../domain/logic.ts';
import { live } from '../../services/sessions.ts';
import { movingAverage } from '../../domain/stats.ts';
import { fmtNum } from '../../domain/units.ts';

const dayMs = (date: string): number => new Date(`${date}T12:00:00`).getTime();
const fmtDay = (t: number): string => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export async function showBody(): Promise<void> {
  const ro = db.inViewer();
  const entries = live(await db.getAll('bodyweight')).sort((a, b) => a.date.localeCompare(b.date));
  const avg = movingAverage(entries.map((e) => ({ date: e.date, kg: e.kg })));

  let delta: string | null = null;
  const last = avg[avg.length - 1];
  if (last) {
    const weekAgo = dayMs(last.date) - 7 * 86_400_000;
    const prev = [...avg].reverse().find((a) => dayMs(a.date) <= weekAgo);
    if (prev) {
      const d = last.kg - prev.kg;
      delta = `${d > 0 ? '+' : ''}${fmtNum(d)} kg vs a week ago (7-day average)`;
    }
  }

  const date = h('input', { type: 'date', value: localDate(), max: localDate(), 'aria-label': 'Date' });
  const kg = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '20', placeholder: 'kg', value: last ? fmtNum(entries[entries.length - 1]?.kg ?? 0) : '', 'aria-label': 'Bodyweight (kg)' });
  const save = (): void => {
    const v = parseFloat(kg.value);
    if (!validKg(v)) return snack('Enter a bodyweight between 20 and 500 kg');
    if (!date.value) return snack('Pick a date');
    void saveBodyweight(v, date.value).then(() => { snack('Bodyweight saved'); return showBody(); });
  };

  mount(byId('app'),
    ro ? null : h('section', { class: 'card' },
      h('h2', null, 'Add bodyweight'),
      h('div', { class: 'grid2' }, date, kg),
      h('button', { type: 'button', class: 'primary block', onclick: save }, 'Save'),
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Trend'),
      delta ? h('p', { class: 'sub' }, delta) : null,
      entries.length === 0
        ? h('p', { class: 'sub' }, 'No entries yet.')
        : lineChart(entries.map((e) => ({ x: dayMs(e.date), y: e.kg })), {
            label: 'Bodyweight over time with 7-day average', fmtX: fmtDay, fmtY: (y) => fmtNum(y),
            avg: avg.map((a) => ({ x: dayMs(a.date), y: a.kg })),
          }),
      h('p', { class: 'sub' }, 'Dots: entries · line: 7-day average'),
    ),
    h('ul', { class: 'history' }, [...entries].reverse().slice(0, 60).map((e) =>
      h('li', { class: 'set' },
        h('span', { class: 'set-main' }, `${e.date} · ${fmtNum(e.kg)} kg`),
        ro ? null : h('button', {
          type: 'button', class: 'icon', 'aria-label': `Delete ${e.date}`,
          onclick: () => { if (confirm(`Delete the ${e.date} entry?`)) void deleteBodyweight(e.date).then(showBody); },
        }, '✕')))),
  );
}
