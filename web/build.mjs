// Local preview build: bundles src/index.jsx WITH react into dist/ so the
// back can serve it at /. The ext side panel does NOT use this output —
// ext/web-ext bundles web/src itself with react externalized to shared/
// (files land there via the githooklib copy handler on -d; commits).
import { build } from "esbuild";
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });

await build({
  entryPoints: [path.join(root, 'src/index.jsx')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  jsx: 'automatic',
  outfile: path.join(dist, 'assets/app.js'),
  logLevel: 'info',
});

fs.writeFileSync(path.join(dist, 'index.html'), `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>lang</title>
<style>html,body{margin:0;height:100%}#root{height:100%;padding:12px;box-sizing:border-box}</style>
<div id="root"></div>
<script type="module" src="/assets/app.js"></script>
`);
console.log('web/dist built');
