/** Typo-tolerant name search. Pure; the index is built once per list so each keystroke only does cheap bounded work. */

export interface Indexed<T> {
  item: T;
  words: string[];
}

export function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function buildIndex<T>(items: T[], nameOf: (t: T) => string): Indexed<T>[] {
  return items.map((item) => {
    const words = normalize(nameOf(item)).split(' ').filter(Boolean);
    // Joined form lets "pullup" / "pulup" find "Pull-up".
    if (words.length > 1) words.push(words.join(''));
    return { item, words };
  });
}

/** Allowed typos by query-token length: short tokens must be exact so "dip" never matches "hip". */
export function maxTypos(len: number): number {
  return len <= 3 ? 0 : len <= 6 ? 1 : 2;
}

/** Optimal-string-alignment distance (insert, delete, substitute, adjacent swap), or max+1 once it must exceed max. */
export function boundedDistance(a: string, b: string, max: number): number {
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  let prev2 = new Array<number>(m + 1).fill(0);
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  let cur = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        v = Math.min(v, (prev2[j - 2] ?? 0) + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[m] ?? max + 1;
}

/** Lower is better; undefined means no match. Exact prefix 0, substring 1, then 2 + typos. */
function tokenScore(token: string, words: string[]): number | undefined {
  const k = maxTypos(token.length);
  let best: number | undefined;
  for (const w of words) {
    let s: number | undefined;
    if (w.startsWith(token)) s = 0;
    else if (w.includes(token)) s = 1;
    else if (k > 0) {
      // Compare against the whole word and the same-length prefix, so a half-typed word still matches.
      const d = Math.min(boundedDistance(token, w, k), boundedDistance(token, w.slice(0, token.length), k));
      if (d <= k) s = 2 + d;
    }
    if (s !== undefined && (best === undefined || s < best)) best = s;
    if (best === 0) break;
  }
  return best;
}

/** Every query token must match some word. Results are ordered best-first; ties keep input order. */
export function search<T>(index: Indexed<T>[], query: string): T[] {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return index.map((x) => x.item);
  const scored: { item: T; score: number; i: number }[] = [];
  index.forEach(({ item, words }, i) => {
    let total = 0;
    for (const t of tokens) {
      const s = tokenScore(t, words);
      if (s === undefined) return;
      total += s;
    }
    scored.push({ item, score: total, i });
  });
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).map((x) => x.item);
}
