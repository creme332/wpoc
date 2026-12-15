const NS = 'http://www.w3.org/2000/svg';

export interface Pt {
  x: number;
  y: number;
}
export interface ChartOpts {
  label: string;
  fmtX: (x: number) => string;
  fmtY: (y: number) => string;
  /** optional second line, e.g. a moving average */
  avg?: Pt[];
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Minimal dependency-free line chart. Styling comes from CSS classes (CSP forbids inline style). */
export function lineChart(points: Pt[], o: ChartOpts): SVGSVGElement {
  const W = 320, H = 150, L = 38, R = 8, T = 10, B = 22;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.label, class: 'chart' });
  const all = [...points, ...(o.avg ?? [])];
  if (all.length === 0) return svg;
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.08;
  y0 -= pad; y1 += pad;
  const sx = (x: number): number => (x1 === x0 ? (L + W - R) / 2 : L + ((x - x0) / (x1 - x0)) * (W - L - R));
  const sy = (y: number): number => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);

  for (const y of [y0 + pad, y1 - pad]) {
    svg.append(el('line', { x1: L, x2: W - R, y1: sy(y), y2: sy(y), class: 'grid' }));
    svg.append(el('text', { x: L - 4, y: sy(y) + 4, class: 'axis end' }, o.fmtY(y)));
  }
  svg.append(el('text', { x: L, y: H - 5, class: 'axis' }, o.fmtX(x0)));
  if (x1 !== x0) svg.append(el('text', { x: W - R, y: H - 5, class: 'axis end' }, o.fmtX(x1)));

  const line = (pts: Pt[], cls: string): void => {
    if (pts.length > 1) svg.append(el('polyline', { points: pts.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' '), class: cls }));
  };
  line(o.avg ?? [], 'avg');
  line(points, 'line');
  for (const p of points) svg.append(el('circle', { cx: sx(p.x), cy: sy(p.y), r: 3, class: 'dot' }));
  return svg;
}
