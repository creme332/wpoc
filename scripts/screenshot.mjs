// Phone screenshots of every main screen for the ui-reviewer agent. Run: npm run shots
// Output: .claude/screenshots/*.png (gitignored). Dev-only; uses playwright (devDependency).
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { extname, join } from 'node:path';

const PORT = 9998;
const OUT = '.claude/screenshots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

execFileSync('node', ['build.mjs'], { stdio: 'inherit' });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const server = createServer((req, res) => {
  const path = req.url === '/' || !req.url ? '/index.html' : req.url.split('?')[0];
  try {
    const body = readFileSync(join('dist', path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT);

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

let n = 0;
const shot = async (name) => {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png` });
};
const tab = (label) => page.locator('#nav button.tab', { hasText: label }).click();

await page.goto(`http://localhost:${PORT}/`);
await page.waitForSelector('#nav button.tab');
await shot('train-home-first-run');
// First run asks for bodyweight; enter one so the rest of the flow shows a normal home.
const bw = page.locator('input[type=number]').first();
if (await bw.isVisible()) {
  await bw.fill('80');
  await page.getByRole('button', { name: 'Save' }).click();
  await shot('train-home');
}

for (const [label, name] of [['Routines', 'routines'], ['History', 'history'], ['Body', 'body'], ['Data', 'data']]) {
  await tab(label);
  await shot(name);
}
await tab('Train');

// Start the first routine and log two sets with the pre-filled values.
const start = page.locator('button', { hasText: /^Start (?!empty)/ }).first();
await start.waitFor({ timeout: 5000 });
{
  await start.click();
  await page.waitForSelector('button.done');
  await shot('workout-start');
  await page.locator('button.done').first().click();
  await shot('workout-after-set-1-rest-timer');
  await page.waitForTimeout(500);
  const done = page.locator('button.done').first();
  if (await done.isVisible()) {
    await done.click();
    await shot('workout-after-set-2');
  }
  await page.getByRole('button', { name: 'Finish' }).click().catch(() => {});
  await shot('workout-finish');
}

await browser.close();
server.close();
console.log(`${n} screenshots in ${OUT}`);
if (errors.length) console.log(`Page errors:\n${errors.join('\n')}`);
