// Phone screenshots of EVERY reachable screen, for the ui-reviewer agent. Run: npm run shots
// The app has no URLs (state-routed), so this crawls it like a user: from a seeded device
// (one finished workout) it taps buttons, and every tap that leads to a new screen layout
// is screenshotted, then explored further. New screens are picked up automatically.
// Output: .claude/screenshots/*.png + manifest.json (gitignored). Dev-only (playwright).
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const PORT = 9998;
const OUT = '.claude/screenshots';
const STATE = join(OUT, '_state.json');
const MAX_DEPTH = 4;
const MAX_SCREENS = 80;
const CONCURRENCY = 4;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// Buttons worth tapping first; everything else is sampled (a list of 40 exercises is one screen type).
const ACTION = /^(\+|new|add|start|edit|open|summary|finish|done|more|filter|sort|view|history|settings|create|save|import|export|resume|rest|set|log)|exercise|routine|workout|body|library|stats|chart|pr\b/i;
const SKIP = /^(back|‹|back to workout)$/i;
// Each distinct button (digits and "Start <name>" normalised) is tapped once per crawl: a screen's
// layout, not how many routines/sets exist, is what the reviewer needs.
const norm = (c) => c.label.replace(/\d+/g, '#').replace(/^(Start|Open|Resume) .+/i, '$1').replace(/^(Done) · set #/i, '$1 · set') + '|' + c.cls;
const tried = new Set();

execFileSync('node', ['build.mjs'], { stdio: 'inherit' });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const server = createServer((req, res) => {
  const path = !req.url || req.url === '/' ? '/index.html' : req.url.split('?')[0];
  try {
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(readFileSync(join('dist', path)));
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT);

const browser = await chromium.launch();
const URL = `http://localhost:${PORT}/`;
const errors = new Set();
const ctxOpts = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function open(storageState) {
  const ctx = await browser.newContext({ ...ctxOpts, storageState });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.add(e.message));
  // Native confirm(): accept 'Finish' so summary screens are reachable; refuse discard/delete.
  page.on('dialog', (d) => void (/finish/i.test(d.message()) ? d.accept() : d.dismiss()));
  await page.goto(URL);
  await page.waitForSelector('#nav button.tab, #app button');
  return { ctx, page };
}

// ---- 1. Seed: first run, set bodyweight, finish one workout so History/Body/PR screens have data.
{
  const { ctx, page } = await open();
  const bw = page.locator('input[type=number]').first();
  if (await bw.isVisible()) {
    await bw.fill('80');
    await page.getByRole('button', { name: 'Save' }).click();
  }
  await page.locator('button', { hasText: /^Start (?!empty)/ }).first().click();
  await page.waitForSelector('button.done');
  for (let i = 0; i < 3; i++) {
    const done = page.locator('button.done').first();
    if (!(await done.isVisible())) break;
    await done.click();
    await page.waitForTimeout(150);
  }
  await page.getByRole('button', { name: 'Finish' }).click().catch(() => {});
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Done$/ }).click().catch(() => {});
  await page.waitForTimeout(300);
  await ctx.storageState({ path: STATE, indexedDB: true });
  await ctx.close();
}

// ---- 2. Crawl helpers (all run against the seeded state).
const candidates = (page, atRoot) =>
  page.evaluate(({ atRoot }) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled; };
    const sel = atRoot ? '#nav button, #app button, #app summary, #app [role=tab]' : '#app button, #app summary, #app [role=tab]';
    const seen = new Map();
    return [...document.querySelectorAll(sel)].filter(vis).map((e) => {
      const label = (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const cls = String(e.className || '');
      const k = `${label}|${cls}`;
      const nth = seen.get(k) ?? 0;
      seen.set(k, nth + 1);
      return { label, cls, nth };
    });
  }, { atRoot });

async function tap(page, c, atRoot) {
  const idx = await page.evaluate(({ c, atRoot }) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled; };
    const sel = atRoot ? '#nav button, #app button, #app summary, #app [role=tab]' : '#app button, #app summary, #app [role=tab]';
    let nth = 0;
    for (const e of document.querySelectorAll(sel)) {
      if (!vis(e)) continue;
      const label = (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (label === c.label && String(e.className || '') === c.cls) {
        if (nth++ === c.nth) { e.setAttribute('data-crawl', '1'); return true; }
      }
    }
    return false;
  }, { c, atRoot });
  if (!idx) return false;
  await page.locator('[data-crawl="1"]').first().click({ timeout: 3000 }).catch(() => {});
  await page.evaluate(() => document.querySelector('[data-crawl]')?.removeAttribute('data-crawl'));
  await page.waitForTimeout(350);
  return true;
}

// Layout fingerprint: classes + input labels, not text, so 40 exercise-detail pages count as one.
const signature = (page) =>
  page.evaluate(() => {
    const set = new Set();
    document.body.querySelectorAll('*').forEach((e) => {
      if (e.closest('#nav') || ['SCRIPT', 'STYLE'].includes(e.tagName)) return;
      set.add(e.tagName + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().replace(/\s+/g, '.') : ''));
    });
    const inputs = [...document.querySelectorAll('#app input, #app select, #app textarea')].map((i) => i.getAttribute('aria-label') || i.placeholder || i.type);
    const active = document.querySelector('#nav .tab.on')?.textContent ?? '';
    const nav = document.getElementById('nav')?.hidden ? 'nonav' : 'nav';
    return [...set].sort().join(',') + '|' + inputs.sort().join(',') + '|' + active + '|' + nav;
  });

const headings = (page) =>
  page.evaluate(() => [...document.querySelectorAll('#app h1, #app h2, #app h3, #app strong')].slice(0, 4).map((e) => e.textContent.trim().slice(0, 40)));

async function replay(path) {
  const { ctx, page } = await open(STATE);
  for (let d = 0; d < path.length; d++) if (!(await tap(page, path[d], d === 0))) break;
  return { ctx, page };
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
const known = new Set();
const manifest = [];
let n = 0;

async function capture(page, path, suffix = '') {
  const name = `${String(++n).padStart(2, '0')}-${path.map((p) => slug(p.label) || 'btn').join('--') || 'start'}${suffix}`;
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const tall = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight * 1.5);
  if (tall && !suffix) await page.screenshot({ path: `${OUT}/${name}--fullpage.png`, fullPage: true });
  manifest.push({ file: `${name}.png`, fullPage: tall && !suffix ? `${name}--fullpage.png` : null, path: path.map((p) => p.label), headings: await headings(page), variant: suffix || null });
}

async function searchVariants(page, path) {
  const search = page.locator('#app input[type=search], #app input[placeholder*="earch" i]').first();
  if (!(await search.isVisible().catch(() => false))) return;
  for (const [q, tag] of [['pull', '--search'], ['zzzz', '--search-empty']]) {
    await search.fill(q);
    await page.waitForTimeout(250);
    await capture(page, path, tag);
  }
  await search.fill('');
}

async function pool(tasks, size = CONCURRENCY) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < tasks.length) out.push(await tasks[i++]());
  }));
  return out;
}

// ---- 3. Crawl, breadth first.
{
  const { ctx, page } = await open(STATE);
  known.add(await signature(page));
  await capture(page, []);
  await ctx.close();
}
let frontier = [[]];
for (let depth = 0; depth < MAX_DEPTH && frontier.length && n < MAX_SCREENS; depth++) {
  const next = [];
  console.log(`depth ${depth}: exploring ${frontier.length} screen(s)`);
  const steps = (await pool(frontier.map((path) => async () => {
    const { ctx, page } = await replay(path);
    const list = (await candidates(page, path.length === 0)).filter((c) => !SKIP.test(c.label) && !tried.has(norm(c)));
    await ctx.close();
    const act = list.filter((c) => ACTION.test(c.label));
    const rest = list.filter((c) => !ACTION.test(c.label)).filter((c, i, a) => a.findIndex((x) => x.cls === c.cls) === i).slice(0, 3);
    console.log(`  [${path.map((p) => p.label).join(' > ') || 'home'}] ${list.length} buttons`);
    const pick = [...act, ...rest].filter((c, i, a) => a.findIndex((x) => norm(x) === norm(c)) === i).slice(0, 14);
    pick.forEach((c) => tried.add(norm(c)));
    return pick.map((c) => [...path, c]);
  }))).flat();

  await pool(steps.map((path) => async () => {
    if (n >= MAX_SCREENS) return;
    const { ctx, page } = await replay(path);
    const sig = await signature(page);
    if (!known.has(sig)) {
      known.add(sig);
      await capture(page, path);
      await searchVariants(page, path);
      next.push(path);
    }
    await ctx.close();
  }), CONCURRENCY);
  frontier = next;
}

// ---- 4. Which view source files/functions render a screen, so the reviewer can check coverage.
const views = {};
for (const f of readdirSync('src/ui/views')) {
  const src = readFileSync(join('src/ui/views', f), 'utf8');
  views[f] = [...src.matchAll(/^(?:export )?(?:async )?function (\w+)[^{]*\{(?:(?!^\}).)*?mount\(\s*(?:app|byId\('app'\))/gms)].map((m) => m[1]);
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ screens: manifest, viewFunctions: views, maxScreensReached: n >= MAX_SCREENS }, null, 2));
rmSync(STATE, { force: true });

await browser.close();
server.close();
console.log(`${n} screenshots in ${OUT} (see manifest.json)${n >= MAX_SCREENS ? ' - hit MAX_SCREENS, raise it' : ''}`);
for (const m of manifest) console.log(`  ${m.file}  [${m.path.join(' > ') || 'home'}]`);
if (errors.size) console.log(`Page errors:\n${[...errors].join('\n')}`);
