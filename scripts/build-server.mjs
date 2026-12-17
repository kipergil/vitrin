// Bundles the Express app into one ESM file for the serverless function.
// npm packages stay external (Vercel traces and installs them); our own
// server/ and shared/ code is inlined so the function has no relative imports to resolve.
import { build } from 'esbuild';

await build({
  entryPoints: ['server/vercel.ts'],
  outfile: 'dist/server/app.mjs',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  packages: 'external',
  logLevel: 'info',
});
