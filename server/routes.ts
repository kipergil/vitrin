/**
 * HTTP layer: check auth, validate with the shared Zod schema, call a service,
 * map errors to status codes. No Directus calls in here.
 */
import express, { type NextFunction, type Request, type RequestHandler, type Response, type Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { Readable } from 'node:stream';
import { z, ZodError, type ZodTypeAny } from 'zod';
import { ImageVariant } from '../shared/enums';
import { limitsFor, MAX_UPLOAD_BYTES } from '../shared/limits';
import {
  categoryInputSchema,
  directoryQuerySchema,
  embedCheckSchema,
  importLinksSchema,
  urlPreviewSchema,
  feedbackCreateSchema,
  feedbackUpdateSchema,
  linkInputSchema,
  profileUpdateSchema,
  projectCreateSchema,
  projectOrderSchema,
  projectUpdateSchema,
  screenshotUpdateSchema,
} from '../shared/schemas';
import type { AppStatus, Me } from '../shared/types';
import type { createAuthHelpers } from './lib/auth';
import { checkEmbeddable } from './lib/embed-check';
import { timingSafeEqual } from 'node:crypto';
import type { ScreenshotProvider } from './lib/screenshot';
import { billingEnabled, createCheckoutUrl, createPortalUrl, type BillingConfig } from './services/billing';
import { directoryMakers, directoryProjects } from './services/directory';
import { AppError, notFound } from './services/errors';
import * as feedback from './services/feedback';
import { importLinks, type MetaFetcher } from './services/import';
import { captureScreenshot, queueScreenshot, runScreenshotJob } from './services/screenshots';
import { toProfile } from './services/mappers';
import { getPublicPortfolio, getPublicProject } from './services/portfolio';
import * as projects from './services/projects';
import { usageFor } from './services/quota';
import { ensureProfile } from './services/users';
import type { Storage, UserRow } from './storage';

export interface RouteDeps {
  storage: Storage;
  auth: ReturnType<typeof createAuthHelpers>;
  billing: BillingConfig;
  /** Off in tests, where every request comes from one address. */
  rateLimits: boolean;
  screenshots: ScreenshotProvider | null;
  fetchMeta: MetaFetcher;
  /** Runs a task after the response; never throws. */
  background: (task: Promise<unknown>) => void;
  cronSecret?: string;
}

/** Per background kick: enough for a handful of captures inside one function's lifetime. */
const KICK = { limit: 6, budgetMs: 40_000 };
/** Per cron run, across every member. */
const SWEEP = { limit: 8, budgetMs: 45_000 };

function bearerMatches(header: string | undefined, secret: string): boolean {
  const given = Buffer.from(header ?? '');
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

const uuid = z.string().uuid();

function limiter(enabled: boolean, windowMs: number, limit: number): RequestHandler {
  if (!enabled) return (_req, _res, next) => next();
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests — slow down a little.', code: 'rate_limited' },
  });
}

const h =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

function parse<S extends ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  return schema.parse(value);
}

const idParam = (req: Request, name = 'id') => parse(uuid, req.params[name]);

export function apiRouter(deps: RouteDeps): Router {
  const { storage, auth, billing } = deps;
  const router = express.Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

  const minute = 60_000;
  const general = limiter(deps.rateLimits, minute, 240);
  const authLimit = limiter(deps.rateLimits, minute, 60); // session resolution / first-request sync
  const writeLimit = limiter(deps.rateLimits, minute, 60);
  const uploadLimit = limiter(deps.rateLimits, 10 * minute, 40);
  const fetchLimit = limiter(deps.rateLimits, minute, 10); // fetches a user-supplied URL
  const paidLimit = limiter(deps.rateLimits, minute, 10); // calls Stripe
  const feedbackLimit = limiter(deps.rateLimits, 10 * minute, 6);

  /** For routes behind isAuthenticated: the member row, guaranteed. */
  const member = async (req: Request): Promise<UserRow> => {
    const user = await auth.getCurrentUser(req);
    if (!user) throw new AppError(401, 'unauthenticated', 'Sign in to continue');
    return user;
  };

  router.use(general);

  // ---- health ------------------------------------------------------------------------
  router.get(
    '/app-status',
    h(async (_req, res) => {
      const checkedAt = new Date().toISOString();
      try {
        const pendingFields = await storage.pendingFields();
        const body: AppStatus = { status: pendingFields.length ? 'degraded' : 'healthy', pendingFields, checkedAt };
        res.json(body);
      } catch {
        const body: AppStatus = { status: 'down', pendingFields: [], checkedAt };
        res.status(503).json(body);
      }
    }),
  );

  // ---- public ------------------------------------------------------------------------
  // The directory is the same for everyone: a short shared cache keeps the home page cheap.
  const directoryCache = (res: Response) => res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120');
  router.get(
    '/directory/projects',
    h(async (req, res) => {
      const page = await directoryProjects(storage, parse(directoryQuerySchema, req.query));
      directoryCache(res);
      res.json(page);
    }),
  );
  router.get(
    '/directory/makers',
    h(async (req, res) => {
      const page = await directoryMakers(storage, parse(directoryQuerySchema, req.query));
      directoryCache(res);
      res.json(page);
    }),
  );
  router.get(
    '/public/u/:username',
    h(async (req, res) => {
      res.json(await getPublicPortfolio(storage, req.params.username, await auth.getCurrentUser(req)));
    }),
  );
  router.get(
    '/public/u/:username/:slug',
    h(async (req, res) => {
      res.json(await getPublicProject(storage, req.params.username, req.params.slug, await auth.getCurrentUser(req)));
    }),
  );
  router.post(
    '/public/projects/:id/feedback',
    feedbackLimit,
    h(async (req, res) => {
      await feedback.submitFeedback(storage, idParam(req), parse(feedbackCreateSchema, req.body));
      res.status(201).json({ ok: true });
    }),
  );
  router.get(
    '/files/:id',
    h(async (req, res) => {
      const id = idParam(req);
      const variant = parse(z.enum(ImageVariant.values).default('cover'), req.query.v);
      let stream: ReadableStream<Uint8Array>;
      try {
        stream = await storage.readImage(id, variant);
      } catch {
        throw notFound('Image not found');
      }
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      Readable.fromWeb(stream as any).on('error', () => res.destroy()).pipe(res);
    }),
  );

  // ---- scheduled jobs (Vercel Cron) ---------------------------------------------------
  router.get(
    '/jobs/screenshots',
    h(async (req, res) => {
      if (!deps.cronSecret) throw new AppError(503, 'not_configured', 'CRON_SECRET is not set');
      if (!bearerMatches(req.headers.authorization, deps.cronSecret)) throw new AppError(401, 'unauthenticated', 'Not allowed');
      res.json(await runScreenshotJob(storage, deps.screenshots, SWEEP));
    }),
  );

  // ---- everything below needs a session ----------------------------------------------
  router.use(authLimit, auth.isAuthenticated);

  router.get(
    '/me',
    h(async (req, res) => {
      const user = await member(req);
      const [profile, usage] = await Promise.all([ensureProfile(storage, user), usageFor(storage, user)]);
      const body: Me = {
        id: user.id,
        email: user.email,
        tier: user.tier ?? 'free',
        isAdmin: Boolean(user.is_admin),
        limits: limitsFor(user.tier),
        usage,
        profile: toProfile(profile),
        billingEnabled: billingEnabled(billing),
      };
      res.json(body);
    }),
  );
  router.patch(
    '/me/profile',
    writeLimit,
    h(async (req, res) => res.json(await projects.updateProfile(storage, await member(req), parse(profileUpdateSchema, req.body)))),
  );

  /** Captures this member's queued screenshots after the response has gone. */
  const kickScreenshots = (user: UserRow) => {
    if (deps.screenshots) deps.background(runScreenshotJob(storage, deps.screenshots, { owner: user.id, ...KICK }));
  };

  router.get('/projects', h(async (req, res) => res.json(await projects.listProjects(storage, await member(req)))));
  router.post(
    '/projects',
    writeLimit,
    h(async (req, res) => {
      const user = await member(req);
      const created = await projects.createProject(storage, user, parse(projectCreateSchema, req.body));
      if (created.screenshotStatus === 'pending') kickScreenshots(user);
      res.status(201).json(created);
    }),
  );
  router.put(
    '/projects/order',
    writeLimit,
    h(async (req, res) => res.json(await projects.reorderProjects(storage, await member(req), parse(projectOrderSchema, req.body).ids))),
  );
  router.post(
    '/projects/import',
    fetchLimit,
    h(async (req, res) => {
      const user = await member(req);
      const result = await importLinks(storage, user, parse(importLinksSchema, req.body).text, deps.fetchMeta);
      if (result.created.length) kickScreenshots(user);
      res.status(201).json(result);
    }),
  );
  router.post(
    '/projects/:id/auto-screenshot',
    fetchLimit,
    h(async (req, res) => {
      if (!deps.screenshots) throw new AppError(503, 'not_configured', 'Automatic screenshots are not set up on this server.');
      const user = await member(req);
      const row = await queueScreenshot(storage, user, idParam(req));
      deps.background(captureScreenshot(storage, deps.screenshots, row));
      res.status(202).json(await projects.projectDetail(storage, row));
    }),
  );
  router.get(
    '/projects/:id',
    h(async (req, res) => {
      const row = await projects.loadOwnedProject(storage, await member(req), idParam(req));
      res.json(await projects.projectDetail(storage, row));
    }),
  );
  router.patch(
    '/projects/:id',
    writeLimit,
    h(async (req, res) => {
      const user = await member(req);
      const input = parse(projectUpdateSchema, req.body);
      const updated = await projects.updateProject(storage, user, idParam(req), input);
      // Only a link change queues a capture; other edits of a still-queued project do not start a second one.
      if (input.projectUrl !== undefined && updated.screenshotStatus === 'pending') kickScreenshots(user);
      res.json(updated);
    }),
  );
  router.delete(
    '/projects/:id',
    writeLimit,
    h(async (req, res) => {
      await projects.deleteProject(storage, await member(req), idParam(req));
      res.status(204).end();
    }),
  );

  router.post(
    '/projects/:id/screenshots',
    uploadLimit,
    upload.single('file'),
    h(async (req, res) => res.status(201).json(await projects.addScreenshot(storage, await member(req), idParam(req), req.file))),
  );
  router.patch(
    '/screenshots/:id',
    writeLimit,
    h(async (req, res) => res.json(await projects.updateScreenshot(storage, await member(req), idParam(req), parse(screenshotUpdateSchema, req.body)))),
  );
  router.delete(
    '/screenshots/:id',
    writeLimit,
    h(async (req, res) => {
      await projects.deleteScreenshot(storage, await member(req), idParam(req));
      res.status(204).end();
    }),
  );
  router.post(
    '/uploads',
    uploadLimit,
    upload.single('file'),
    h(async (req, res) => res.status(201).json({ fileId: await projects.uploadImage(storage, await member(req), req.file) })),
  );

  router.get('/categories', h(async (req, res) => res.json(await projects.listCategories(storage, await member(req)))));
  router.post(
    '/categories',
    writeLimit,
    h(async (req, res) => res.status(201).json(await projects.createCategory(storage, await member(req), parse(categoryInputSchema, req.body)))),
  );
  router.patch(
    '/categories/:id',
    writeLimit,
    h(async (req, res) => res.json(await projects.renameCategory(storage, await member(req), idParam(req), parse(categoryInputSchema, req.body)))),
  );
  router.delete(
    '/categories/:id',
    writeLimit,
    h(async (req, res) => {
      await projects.deleteCategory(storage, await member(req), idParam(req));
      res.status(204).end();
    }),
  );

  router.get('/links', h(async (req, res) => res.json(await projects.listProfileLinks(storage, await member(req)))));
  router.post(
    '/links',
    writeLimit,
    h(async (req, res) => res.status(201).json(await projects.createLink(storage, await member(req), parse(linkInputSchema, req.body)))),
  );
  router.delete(
    '/links/:id',
    writeLimit,
    h(async (req, res) => {
      await projects.deleteLink(storage, await member(req), idParam(req));
      res.status(204).end();
    }),
  );

  router.get('/feedback', h(async (req, res) => res.json(await feedback.listFeedback(storage, await member(req)))));
  router.patch(
    '/feedback/:id',
    writeLimit,
    h(async (req, res) =>
      res.json(await feedback.setFeedbackStatus(storage, await member(req), idParam(req), parse(feedbackUpdateSchema, req.body).status)),
    ),
  );
  router.delete(
    '/feedback/:id',
    writeLimit,
    h(async (req, res) => {
      await feedback.deleteFeedback(storage, await member(req), idParam(req));
      res.status(204).end();
    }),
  );

  router.post(
    '/embed-check',
    fetchLimit,
    h(async (req, res) => {
      await member(req);
      res.json(await checkEmbeddable(parse(embedCheckSchema, req.body).url));
    }),
  );

  // Suggests a title and description from the project's own page. Same guard and limiter as the embed check.
  router.post(
    '/url-preview',
    fetchLimit,
    h(async (req, res) => {
      await member(req);
      res.json(await deps.fetchMeta(parse(urlPreviewSchema, req.body).url));
    }),
  );

  router.post('/billing/checkout', paidLimit, h(async (req, res) => res.json({ url: await createCheckoutUrl(billing, await member(req)) })));
  router.post('/billing/portal', paidLimit, h(async (req, res) => res.json({ url: await createPortalUrl(billing, await member(req)) })));

  router.use((_req, res) => {
    res.status(404).json({ error: 'Not found', code: 'not_found' });
  });

  router.use(errorHandler);
  return router;
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({
      error: error.issues[0]?.message ?? 'Invalid input',
      code: 'invalid_input',
      issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (error instanceof AppError) {
    res.status(error.status).json({ error: error.message, code: error.code });
    return;
  }
  if (error instanceof multer.MulterError) {
    res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Images can be up to 4 MB.' : 'Upload failed', code: 'bad_upload' });
    return;
  }
  if ((error as { type?: string })?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON', code: 'bad_request' });
    return;
  }
  console.error('[api]', error);
  res.status(500).json({ error: 'Something went wrong on our side.', code: 'internal' });
}
