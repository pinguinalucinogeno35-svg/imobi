import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

// Classic bundles also run under file://; catalog data is embedded, not fetched.
await build({
  absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
  entryPoints: { 'app.bundle': 'public/app.js', 'admin/admin.bundle': 'public/admin/admin.js' },
  outdir: 'public',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  legalComments: 'none',
});
