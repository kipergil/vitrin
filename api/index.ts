/**
 * The serverless entrypoint. Builds the app once per cold start; Vercel routes
 * only /api/* and the share routes (/u/*) here — see vercel.json.
 */
// @ts-ignore — produced by `npm run build` (scripts/build-server.mjs)
import { createVercelApp } from '../dist/server/app.mjs';

const app = createVercelApp();

export default app;
