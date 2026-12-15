import * as esbuild from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';
import { watch } from 'node:fs';

const serve = process.argv.includes('--serve');
const statics = ['index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
const copyStatics = () => Promise.all(statics.map((f) => cp(f, `dist/${f}`)));

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
await copyStatics();

const ctx = await esbuild.context({
  entryPoints: { app: 'src/app/main.ts', sw: 'src/app/sw.ts' },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: serve,
  minify: !serve,
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  logLevel: 'info',
});

if (serve) {
  await ctx.watch();
  for (const f of statics) watch(f, () => void copyStatics());
  const { port } = await ctx.serve({ servedir: 'dist', port: 9999 });
  console.log(`Serving http://localhost:${port}`);
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
