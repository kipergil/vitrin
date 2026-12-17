/** Bundled to dist/server/app.mjs by the build; api/index.ts imports the bundle. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { waitUntil } from '@vercel/functions';
import { buildAppFromEnv } from './app';

export function createVercelApp() {
  process.env.CLERK_PUBLISHABLE_KEY ??= process.env.VITE_CLERK_PUBLISHABLE_KEY;
  let shell: Promise<string> | undefined;
  return buildAppFromEnv({
    indexHtml: () => (shell ??= readFile(path.join(process.cwd(), 'dist/public/index.html'), 'utf8')),
    background: (task) => waitUntil(task),
  });
}
