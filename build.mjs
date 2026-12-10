import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const outputDirectory = new URL('./dist/plugin/', import.meta.url);
await mkdir(outputDirectory, { recursive: true });

const [panelBundle, panelHtml] = await Promise.all([
  build({
    entryPoints: ['src/panel.js'],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    write: false,
    supported: { 'inline-script': false },
  }),
  readFile(new URL('./src/panel.html', import.meta.url), 'utf8'),
]);

await Promise.all([
  build({
    entryPoints: ['src/server.js'],
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'cjs',
    outfile: 'dist/plugin/server.cjs',
  }),
  cp(new URL('./plugin/', import.meta.url), outputDirectory, { recursive: true }),
  writeFile(
    new URL('panel.html', outputDirectory),
    panelHtml.replace('</body>', () => `<script>${panelBundle.outputFiles[0].text}</script>\n</body>`),
  ),
]);
