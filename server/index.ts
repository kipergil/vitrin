/** Local dev server: the API plus the SPA through Vite middleware, on one port. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { buildAppFromEnv } from './app';

process.env.CLERK_PUBLISHABLE_KEY ??= process.env.VITE_CLERK_PUBLISHABLE_KEY;

const root = path.resolve(import.meta.dirname, '..');
const vite = await createViteServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { middlewareMode: true }, appType: 'custom' });

const indexHtml = async (url: string) =>
  vite.transformIndexHtml(url, await readFile(path.join(root, 'client/index.html'), 'utf8'));

const app = buildAppFromEnv({ indexHtml });
app.use(vite.middlewares);
app.use(async (req, res, next) => {
  if (req.method !== 'GET') return next();
  try {
    res.type('html').send(await indexHtml(req.originalUrl));
  } catch (error) {
    next(error);
  }
});

const port = Number(process.env.PORT ?? 5000);
app.listen(port, () => console.log(`Vitrin dev server on http://localhost:${port}`));
