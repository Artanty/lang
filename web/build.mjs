// Local preview build: bundles src/index.jsx WITH react into dist/ so the
// back can serve it at /. The ext side panel does NOT use this output —
// ext/web-ext bundles web/src itself with react externalized to shared/
// (files land there via the githooklib copy handler on -d; commits).
// PRJ_LANG_BACK_URL comes from web/.env at BUILD time (the frontend dotenv
// convention; ext consumers never see it — the ext build keeps localhost).
// Safe api v2 row order, same as back/config.py: PRJ_LANG_BACK_URL first
// (serf writes safe rows verbatim with the PRJ_ prefix), bare LANG_BACK_URL
// second so a plain local .env keeps working.
import { build } from "esbuild";
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');

// web/.env — real env wins over the file
const envPath = path.join(root, '.env');
const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const fromFile = (name) => {
  const m = [...envText.matchAll(new RegExp('^\\s*' + name + '\\s*=\\s*(.*)\\s*$', 'gm'))].at(-1);
  return m ? m[1].replace(/^["']|["']$/g, '') : '';
};
let LANG_BACK_URL =
  process.env.PRJ_LANG_BACK_URL ||
  process.env.LANG_BACK_URL ||
  fromFile('PRJ_LANG_BACK_URL') ||
  fromFile('LANG_BACK_URL') ||
  '';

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
