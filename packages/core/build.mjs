import { build } from 'esbuild';

// The page script has to be one classic file that runs before anything else on the page.
await build({
  entryPoints: ['src/embed.ts'],
  outfile: '../../apps/web/public/soundproof-page.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'chrome110',
  logLevel: 'info',
});
