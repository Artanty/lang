/** Bundle the preview page into dist/ (served by lang back at /). */
import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/static', { recursive: true });

await build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2020',
    outfile: 'dist/static/main.js',
    legalComments: 'none',
    logLevel: 'info',
});

await cp('index.html', 'dist/index.html');
console.log('dist/ ready (index.html + static/main.js)');
