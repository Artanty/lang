// Local preview build: bundles src/index.jsx WITH react into dist/ so the
// back can serve it at /. The ext side panel does NOT use this output —
// ext/web-ext bundles web/src itself with react externalized to shared/
// (files land there via the githooklib copy handler on -d; commits).
// LANG_BACK_URL comes from web/.env at BUILD time (the frontend dotenv
// convention; ext consumers never see it — the ext build keeps localhost).
import { build } from "esbuild";
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');

// web/.env — only LANG_BACK_URL is honored, real env wins over the file
let LANG_BACK_URL = process.env.LANG_BACK_URL || '';
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*LANG_BACK_URL\s*=\s*(.*)\s*$/);
    if (m && !process.env.LANG_BACK_URL) LANG_BACK_URL = m[1].replace(/^["']|["']$/g, '');
  }
}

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
  define: { 'import.meta.env.LANG_BACK_URL': JSON.stringify(LANG_BACK_URL) },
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
